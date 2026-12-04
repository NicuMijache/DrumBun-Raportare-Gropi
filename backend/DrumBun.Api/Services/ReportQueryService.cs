using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;

namespace DrumBun.Api.Services;

/// <summary>
/// Citirea rapoartelor (harta, detaliul, „Rapoartele mele”, gropile apropiate), cu regulile de vizibilitate:
/// respinsele nu apar pe hartă și nici la /nearby, iar un respins îl văd doar autorul și moderatorii.
/// </summary>
public sealed class ReportQueryService(AppDbContext db)
{
    /// <summary>Raza implicită și cea maximă pentru /nearby, în metri.</summary>
    public const double DefaultNearbyRadius = 30;
    public const double MaxNearbyRadius = 200;

    /// <summary>Rapoartele din zona hărții, fără cele respinse.</summary>
    public async Task<IReadOnlyList<ReportDto>> InBoundsAsync(BoundingBox box, Viewer viewer, CancellationToken ct)
    {
        // Harta lucrează în grade (dreptunghi lng/lat), nu pe sferă, deci comparăm ca geometry: „punctul e în
        // dreptunghi” (&&), exact ca mock-ul, și merge și pentru valori în afara [-180, 180] (hartă micșorată).
        // Valorile intră ca parametri SQL (nu lipite în text): fără risc de SQL injection.
        // Indexul IX_Reports_Location_Geometry (migrația AddMapIndex) face căutarea rapidă.
        // xmin (versiunea rândului, vezi AppDbContext) e o coloană de sistem: „*” nu o include, deci o cerem explicit.
        var inBox = db.Reports.FromSql($"""
            SELECT *, xmin FROM "Reports"
            WHERE "Location"::geometry && ST_MakeEnvelope({box.MinLng}, {box.MinLat}, {box.MaxLng}, {box.MaxLat}, 4326)
            """);
        var reports = await WithHistory(inBox)
            .Where(r => r.Status != ReportStatus.Rejected)
            .ToListAsync(ct);
        return await ToDtosAsync(reports, viewer, ct);
    }

    /// <summary>Un raport; null dacă nu există sau dacă e respins și cel care întreabă nu are voie să-l vadă.</summary>
    public async Task<ReportDto?> ByIdAsync(Guid id, Viewer viewer, CancellationToken ct)
    {
        var report = await WithHistory().SingleOrDefaultAsync(r => r.Id == id, ct);
        if (report is null || !report.IsVisibleTo(viewer.UserId, viewer.IsModerator)) return null;
        return (await ToDtosAsync([report], viewer, ct))[0];
    }

    /// <summary>„Rapoartele mele”: cele mai noi primele, inclusiv cele respinse.</summary>
    public async Task<IReadOnlyList<ReportDto>> MineAsync(Viewer viewer, CancellationToken ct)
    {
        var reports = await WithHistory()
            .Where(r => r.AuthorId == viewer.UserId)
            .OrderByDescending(r => r.CreatedAt)
            .ToListAsync(ct);
        return await ToDtosAsync(reports, viewer, ct);
    }

    /// <summary>Toate rapoartele (inclusiv respinse), opțional doar cu un status: lista moderatorului.</summary>
    public async Task<IReadOnlyList<ReportDto>> AllAsync(ReportStatus? status, Viewer viewer, CancellationToken ct)
    {
        var query = WithHistory();
        if (status is { } only) query = query.Where(r => r.Status == only);
        return await ToDtosAsync(await query.ToListAsync(ct), viewer, ct);
    }

    /// <summary>
    /// Gropile la cel mult <paramref name="radius"/> metri (max. 200), cele mai apropiate primele, fără respinse.
    /// PostGIS: ST_DWithin + ST_Distance pe geography (distanțe în metri, cu indexul GiST).
    /// </summary>
    public async Task<IReadOnlyList<ReportDto>> NearbyAsync(double? lat, double? lng, double? radius, Viewer viewer,
        CancellationToken ct)
    {
        var center = GeoPoint.From(lat, lng);
        var meters = Math.Clamp(radius is { } r && double.IsFinite(r) ? r : DefaultNearbyRadius, 0, MaxNearbyRadius);

        var point = new Point(center.Lng, center.Lat) { SRID = Report.Srid };
        var reports = await WithHistory()
            .Where(x => x.Status != ReportStatus.Rejected && x.Location.IsWithinDistance(point, meters))
            .OrderBy(x => x.Location.Distance(point))
            .ToListAsync(ct);
        return await ToDtosAsync(reports, viewer, ct);
    }

    private IQueryable<Report> WithHistory(IQueryable<Report>? source = null) =>
        (source ?? db.Reports).AsNoTracking().Include(r => r.StatusHistory);

    /// <summary>
    /// Transformă rapoartele în răspunsul pentru cel care întreabă. Confirmările se numără într-o singură
    /// interogare pentru toate rapoartele (nu câte una pe raport).
    /// </summary>
    private async Task<IReadOnlyList<ReportDto>> ToDtosAsync(IReadOnlyList<Report> reports, Viewer viewer, CancellationToken ct)
    {
        var ids = reports.Select(r => r.Id).ToList();
        var stats = await db.ReportConfirmations
            .Where(c => ids.Contains(c.ReportId))
            .GroupBy(c => c.ReportId)
            .Select(g => new { ReportId = g.Key, Count = g.Count(), Mine = g.Count(c => c.UserId == viewer.UserId) > 0 })
            .ToDictionaryAsync(s => s.ReportId, ct);

        return reports.Select(r => ReportMapping.ToDto(r,
            stats.TryGetValue(r.Id, out var s) ? s.Count : 0,
            s?.Mine ?? false,
            viewer)).ToList();
    }
}
