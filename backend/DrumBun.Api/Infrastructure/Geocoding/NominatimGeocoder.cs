using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using DrumBun.Api.Domain;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Infrastructure.Geocoding;

/// <summary>Setările geocodării (secțiunea „Geocoding” din appsettings.json).</summary>
public sealed class GeocodingOptions
{
    public const string Section = "Geocoding";

    public string BaseUrl { get; set; } = "https://nominatim.openstreetmap.org";

    /// <summary>Nominatim cere un User-Agent care identifică aplicația; generic, fără date personale.</summary>
    public string UserAgent { get; set; } = "DrumBun/1.0 (aplicatie demonstrativa de raportare a gropilor)";

    /// <summary>Cât așteptăm cel mult (rândul + răspunsul); după aceea raportul se salvează fără adresă.</summary>
    public double TimeoutSeconds { get; set; } = 5;

    public bool IsValid() =>
        Uri.TryCreate(BaseUrl, UriKind.Absolute, out _) && !string.IsNullOrWhiteSpace(UserAgent) && TimeoutSeconds > 0;
}

/// <summary>
/// Geocodarea prin Nominatim (OpenStreetMap), cu aceeași interpretare ca frontend-ul
/// (frontend/src/api/geocode.ts). Respectă regula Nominatim: cel mult o cerere pe secundă, pentru tot serverul
/// (de aceea clasa e singleton, iar cererile își așteaptă rândul).
/// </summary>
public sealed class NominatimGeocoder(
    IHttpClientFactory httpClients, IOptions<GeocodingOptions> options, TimeProvider time, ILogger<NominatimGeocoder> log)
    : IGeocoder
{
    public const string HttpClientName = "nominatim";
    public static readonly TimeSpan MinInterval = TimeSpan.FromSeconds(1);

    private readonly SemaphoreSlim _turn = new(1, 1);
    private DateTimeOffset _nextAllowed = DateTimeOffset.MinValue;

    public async Task<Address?> ReverseAsync(double lat, double lng, CancellationToken ct)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(options.Value.TimeoutSeconds), time);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, timeout.Token);
        try
        {
            await WaitTurnAsync(linked.Token);
            // Numerele cu punct zecimal, indiferent de limba sistemului (pe un Windows în română ar ieși „44,3”).
            var url = FormattableString.Invariant(
                $"reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=ro&lat={lat}&lon={lng}");
            var body = await httpClients.CreateClient(HttpClientName)
                .GetFromJsonAsync<NominatimResponse>(url, linked.Token);
            return ToAddress(body?.Address);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException
                                  || (e is OperationCanceledException && !ct.IsCancellationRequested))
        {
            // Serviciul extern a căzut, a răspuns greșit sau prea încet: raportul se creează fără adresă.
            // (Dacă însă clientul și-a anulat cererea, excepția merge mai departe.)
            log.LogWarning(e, "Geocodarea inversă a eșuat; raportul se salvează fără adresă.");
            return null;
        }
    }

    /// <summary>Așteaptă până a trecut cel puțin o secundă de la cererea anterioară (o singură cerere odată).</summary>
    private async Task WaitTurnAsync(CancellationToken ct)
    {
        await _turn.WaitAsync(ct);
        try
        {
            var wait = _nextAllowed - time.GetUtcNow();
            if (wait > TimeSpan.Zero) await Task.Delay(wait, time, ct);
            _nextAllowed = time.GetUtcNow() + MinInterval;
        }
        finally
        {
            _turn.Release();
        }
    }

    /// <summary>
    /// Ca în geocode.ts: strada = drum | zonă pietonală | alee + număr; zona = cartier + oraș.
    /// Fără stradă și fără zonă → null (adresă necunoscută).
    /// </summary>
    public static Address? ToAddress(NominatimAddress? a)
    {
        if (a is null) return null;
        var road = a.Road ?? a.Pedestrian ?? a.Footway;
        var district = a.Suburb ?? a.Quarter ?? a.Neighbourhood;
        var city = a.City ?? a.Town ?? a.Village;

        var street = string.IsNullOrEmpty(road) ? null : JoinNonEmpty(" ", road, a.HouseNumber);
        var area = JoinNonEmpty(", ", district, city);
        return street is null && area is null ? null : new Address(street, area);
    }

    private static string? JoinNonEmpty(string separator, params string?[] parts)
    {
        var text = string.Join(separator, parts.Where(p => !string.IsNullOrEmpty(p)));
        return text.Length == 0 ? null : text;
    }
}

/// <summary>Răspunsul Nominatim (doar câmpurile folosite).</summary>
public sealed record NominatimResponse(NominatimAddress? Address);

public sealed record NominatimAddress(
    string? Road, string? Pedestrian, string? Footway,
    [property: JsonPropertyName("house_number")] string? HouseNumber,
    string? Suburb, string? Quarter, string? Neighbourhood,
    string? City, string? Town, string? Village);
