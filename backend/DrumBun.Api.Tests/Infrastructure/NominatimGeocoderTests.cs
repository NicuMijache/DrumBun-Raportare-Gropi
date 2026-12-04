using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Text;
using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Geocoding;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;

namespace DrumBun.Api.Tests.Infrastructure;

/// <summary>
/// Geocodarea prin Nominatim, fără internet: răspunsurile vin de la un handler HTTP de test, iar timpul
/// de la un ceas fals (FakeTimeProvider), ca limita de o cerere pe secundă să se testeze fără așteptare reală.
/// </summary>
public sealed class NominatimGeocoderTests
{
    private const double Lat = 44.3191, Lng = 23.7965;

    /// <summary>Răspunde ce alege testul și ține minte cererile primite.</summary>
    private sealed class FakeHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> respond)
        : HttpMessageHandler
    {
        public List<Uri> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request.RequestUri!);
            return respond(request, ct);
        }
    }

    private sealed class FakeHttpClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) =>
            new(handler, disposeHandler: false) { BaseAddress = new Uri("https://nominatim.test/") };
    }

    private static FakeHandler Json(string body) => new((_, _) => Task.FromResult(
        new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") }));

    private static NominatimGeocoder Create(HttpMessageHandler handler, TimeProvider? time = null) =>
        new(new FakeHttpClientFactory(handler), Options.Create(new GeocodingOptions()), time ?? new FakeTimeProvider(),
            NullLogger<NominatimGeocoder>.Instance);

    [Fact]
    public async Task Reads_the_street_and_area_like_the_frontend()
    {
        var handler = Json("""{"address":{"road":"Strada Olteț","house_number":"7","suburb":"Centru","city":"Craiova"}}""");

        var address = await Create(handler).ReverseAsync(Lat, Lng, CancellationToken.None);

        Assert.Equal(new Address("Strada Olteț 7", "Centru, Craiova"), address);
    }

    [Fact]
    public async Task Sends_the_same_request_as_the_frontend_whatever_the_system_language()
    {
        var handler = Json("""{"address":{"city":"Craiova"}}""");
        var previous = CultureInfo.CurrentCulture;
        CultureInfo.CurrentCulture = new CultureInfo("ro-RO"); // aici 44.3191 s-ar scrie „44,3191”
        try
        {
            await Create(handler).ReverseAsync(Lat, Lng, CancellationToken.None);
        }
        finally
        {
            CultureInfo.CurrentCulture = previous;
        }

        var request = Assert.Single(handler.Requests);
        Assert.Equal(
            "https://nominatim.test/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=ro&lat=44.3191&lon=23.7965",
            request.ToString());
    }

    public static TheoryData<NominatimAddress?, Address?> Addresses => new()
    {
        { Nominatim(road: "Calea Unirii", house: "12", suburb: "Centru", city: "Craiova"), new("Calea Unirii 12", "Centru, Craiova") },
        { Nominatim(pedestrian: "Aleea Teatrului", quarter: "Ultracentral", town: "Filiași"), new("Aleea Teatrului", "Ultracentral, Filiași") },
        { Nominatim(footway: "Aleea 1", village: "Ișalnița"), new("Aleea 1", "Ișalnița") },
        { Nominatim(neighbourhood: "Rovine", city: "Craiova"), new(null, "Rovine, Craiova") },
        { Nominatim(road: "Strada Fără Oraș"), new("Strada Fără Oraș", null) },
        // Ca operatorul ?? din JavaScript: un drum gol („”) nu trece la zona pietonală, deci fără stradă.
        { Nominatim(road: "", pedestrian: "Aleea X", city: "Craiova"), new(null, "Craiova") },
        { Nominatim(), null }, // nimic cunoscut
        { null, null },        // răspuns fără adresă (ex. {"error":"Unable to geocode"})
    };

    [Theory]
    [MemberData(nameof(Addresses))]
    public void Interprets_the_address_like_geocode_ts(NominatimAddress? input, Address? expected) =>
        Assert.Equal(expected, NominatimGeocoder.ToAddress(input));

    [Fact]
    public async Task No_address_in_the_answer_means_null()
    {
        var address = await Create(Json("""{"error":"Unable to geocode"}""")).ReverseAsync(Lat, Lng, CancellationToken.None);
        Assert.Null(address);
    }

    public static TheoryData<string> Failures => new() { "http500", "network", "not-json" };

    [Theory]
    [MemberData(nameof(Failures))]
    public async Task Service_failures_give_null_instead_of_an_error(string failure)
    {
        var handler = new FakeHandler((_, _) => failure switch
        {
            "http500" => Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError)),
            "network" => throw new HttpRequestException("fără rețea"),
            _ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<html>", Encoding.UTF8, "application/json") }),
        });

        Assert.Null(await Create(handler).ReverseAsync(Lat, Lng, CancellationToken.None));
    }

    [Fact]
    public async Task A_slow_service_gives_null_after_the_timeout()
    {
        var time = new FakeTimeProvider();
        var handler = new FakeHandler(async (_, ct) =>
        {
            await Task.Delay(Timeout.Infinite, ct); // nu răspunde niciodată
            throw new UnreachableException();
        });

        var pending = Create(handler, time).ReverseAsync(Lat, Lng, CancellationToken.None);
        Assert.False(pending.IsCompleted);
        time.Advance(TimeSpan.FromSeconds(new GeocodingOptions().TimeoutSeconds));

        Assert.Null(await pending);
    }

    [Fact]
    public async Task A_cancelled_request_is_not_hidden()
    {
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();
        var geocoder = Create(Json("{}"));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => geocoder.ReverseAsync(Lat, Lng, cancelled.Token));
    }

    [Fact]
    public async Task Waits_at_least_one_second_between_requests()
    {
        var time = new FakeTimeProvider();
        var handler = Json("""{"address":{"city":"Craiova"}}""");
        var geocoder = Create(handler, time);

        await geocoder.ReverseAsync(Lat, Lng, CancellationToken.None); // prima: imediat
        var second = geocoder.ReverseAsync(Lat, Lng, CancellationToken.None);

        time.Advance(TimeSpan.FromMilliseconds(999));
        Assert.False(second.IsCompleted);
        Assert.Single(handler.Requests);

        time.Advance(TimeSpan.FromMilliseconds(1));
        await second;
        Assert.Equal(2, handler.Requests.Count);
    }

    private static NominatimAddress Nominatim(
        string? road = null, string? pedestrian = null, string? footway = null, string? house = null,
        string? suburb = null, string? quarter = null, string? neighbourhood = null,
        string? city = null, string? town = null, string? village = null) =>
        new(road, pedestrian, footway, house, suburb, quarter, neighbourhood, city, town, village);
}
