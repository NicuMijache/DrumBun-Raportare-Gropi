using System.Net;
using System.Text.Json;
using DrumBun.Api.Domain;

namespace DrumBun.Api.Tests.Controllers;

/// <summary>
/// GET /api/geocode/reverse, numele străzii de sub pin. Cererea e exact cea pe care o face
/// frontend/src/api/geocode.ts (cu parametrii Nominatim), iar răspunsul trebuie să aibă forma Nominatim.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class GeocodeTests(DrumBunFactory factory) : IDisposable
{
    // Aceeași cerere ca în geocode.ts, cu VITE_GEOCODER_URL=/api/geocode.
    private const string FrontendUrl =
        "/api/geocode/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=ro&lat=44.3191&lon=23.7965";

    public void Dispose() => factory.Geocoder.Result = StubGeocoder.Default;

    private Task<HttpClient> DemoAsync() =>
        TestAccounts.LoggedInClientAsync(factory, TestAccounts.Demo.Email, TestAccounts.Demo.Password);

    private static async Task<JsonElement> AddressAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("address").Clone();
    }

    [Fact]
    public async Task Without_login_returns_401()
    {
        var response = await factory.CreateClient().GetAsync(FrontendUrl);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Returns_the_address_in_the_Nominatim_shape_the_frontend_reads()
    {
        var client = await DemoAsync();

        var address = await AddressAsync(await client.GetAsync(FrontendUrl));

        Assert.Equal("Strada Olteț 7", address.GetProperty("road").GetString());
        Assert.Equal("Centru, Craiova", address.GetProperty("suburb").GetString());
        Assert.Equal((44.3191, 23.7965), factory.Geocoder.LastPoint); // „lon”, ca la Nominatim, nu „lng”
    }

    [Fact]
    public async Task No_address_found_returns_an_empty_address_not_an_error()
    {
        factory.Geocoder.Result = null; // nimic găsit sau Nominatim n-a răspuns
        var client = await DemoAsync();

        var address = await AddressAsync(await client.GetAsync(FrontendUrl));

        Assert.Equal(JsonValueKind.Null, address.GetProperty("road").ValueKind);
        Assert.Equal(JsonValueKind.Null, address.GetProperty("suburb").ValueKind);
    }

    [Fact]
    public async Task Only_the_street_known()
    {
        factory.Geocoder.Result = new Address("Calea Unirii", null);
        var client = await DemoAsync();

        var address = await AddressAsync(await client.GetAsync(FrontendUrl));

        Assert.Equal("Calea Unirii", address.GetProperty("road").GetString());
        Assert.Equal(JsonValueKind.Null, address.GetProperty("suburb").ValueKind);
    }

    [Theory]
    [InlineData("/api/geocode/reverse")]
    [InlineData("/api/geocode/reverse?lat=44.3")]
    [InlineData("/api/geocode/reverse?lon=23.8")]
    [InlineData("/api/geocode/reverse?lat=91&lon=23.8")]
    [InlineData("/api/geocode/reverse?lat=44.3&lon=181")]
    public async Task Invalid_coordinates_return_400_without_calling_Nominatim(string url)
    {
        var client = await DemoAsync();
        var calls = factory.Geocoder.Calls;

        var response = await client.GetAsync(url);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(["InvalidCoordinates"], json.RootElement.GetProperty("errors").EnumerateObject().Select(p => p.Name));
        Assert.Equal(calls, factory.Geocoder.Calls);
    }
}
