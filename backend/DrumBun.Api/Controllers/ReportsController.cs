using DrumBun.Api.Contracts;
using DrumBun.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DrumBun.Api.Controllers;

/// <summary>Rapoartele. Totul cere login, inclusiv citirea hărții (decizia din 2026-11-20).</summary>
[ApiController]
[Route("api/reports")]
[Authorize]
public sealed class ReportsController(ReportQueryService queries, ReportService reports) : ControllerBase
{
    /// <summary>GET /api/reports?bbox=minLng,minLat,maxLng,maxLat → GeoJSON, fără rapoartele respinse.</summary>
    [HttpGet]
    public async Task<FeatureCollectionDto> InBounds([FromQuery] string? bbox, CancellationToken ct) =>
        FeatureCollectionDto.From(await queries.InBoundsAsync(BoundingBox.Parse(bbox), Viewer.From(User), ct));

    /// <summary>GET /api/reports/{id} → 404 dacă nu există sau dacă e un respins al altcuiva.</summary>
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ReportDto>> ById(Guid id, CancellationToken ct) =>
        await queries.ByIdAsync(id, Viewer.From(User), ct) is { } report ? report : NotFound();

    /// <summary>GET /api/reports/mine → rapoartele mele, cele mai noi primele, inclusiv respinse.</summary>
    [HttpGet("mine")]
    public Task<IReadOnlyList<ReportDto>> Mine(CancellationToken ct) => queries.MineAsync(Viewer.From(User), ct);

    /// <summary>GET /api/reports/nearby?lat=&amp;lng=&amp;radius=30 → cele mai apropiate primele, fără respinse.</summary>
    [HttpGet("nearby")]
    public Task<IReadOnlyList<ReportDto>> Nearby(double? lat, double? lng, double? radius, CancellationToken ct) =>
        queries.NearbyAsync(lat, lng, radius, Viewer.From(User), ct);

    /// <summary>
    /// POST /api/reports (multipart: photo, lat, lng, description?) → 201 + raportul creat; statusul spune ce a
    /// decis detectorul (verificat / în verificare / respins).
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ReportDto>> Create([FromForm] CreateReportForm form, CancellationToken ct)
    {
        // Mărimea se verifică înainte să citim poza în memorie (Kestrel oprește oricum cererile peste 30 MB).
        PhotoRules.EnsureSize(form.Photo?.Length ?? 0);
        var photo = new byte[form.Photo!.Length];
        await using (var stream = form.Photo.OpenReadStream()) await stream.ReadExactlyAsync(photo, ct);

        var input = new NewReport(photo, CreateReportForm.ParseCoordinate(form.Lat),
            CreateReportForm.ParseCoordinate(form.Lng), form.Description);
        var report = await reports.CreateAsync(input, Viewer.From(User), ct);
        return CreatedAtAction(nameof(ById), new { id = report.Id }, report);
    }
}
