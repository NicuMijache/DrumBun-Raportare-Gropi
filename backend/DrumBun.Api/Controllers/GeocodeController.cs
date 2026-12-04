using DrumBun.Api.Contracts;
using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Geocoding;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DrumBun.Api.Controllers;

/// <summary>
/// Numele străzii de sub pin, pentru formularul de raportare. Frontend-ul nu mai vorbește direct cu Nominatim:
/// trece prin noi, deci toți utilizatorii împart același cache și aceeași limită de o cerere pe secundă, iar
/// coordonatele lor nu ajung la un serviciu extern împreună cu adresa lor IP.
/// </summary>
[ApiController]
[Route("api/geocode")]
[Authorize] // doar utilizatorii logați raportează; fără login, oricine ar putea consuma limita Nominatim
public sealed class GeocodeController(IGeocoder geocoder) : ControllerBase
{
    /// <summary>
    /// GET /api/geocode/reverse?lat=&amp;lon= → { address: { road, suburb } } (aceeași adresă ca la crearea
    /// raportului, din același cache). Parametrii în plus trimiși de frontend pentru Nominatim (format, zoom...)
    /// sunt ignorați. 400 InvalidCoordinates pentru coordonate lipsă sau în afara limitelor.
    /// </summary>
    [HttpGet("reverse")]
    public async Task<ReverseGeocodeDto> Reverse(double? lat, double? lon, CancellationToken ct)
    {
        var point = GeoPoint.From(lat, lon);
        return ReverseGeocodeDto.From(await geocoder.ReverseAsync(point.Lat, point.Lng, ct));
    }
}
