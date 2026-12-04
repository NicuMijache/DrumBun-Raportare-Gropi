using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace DrumBun.Api.Services;

/// <summary>
/// Moderarea: lista cu prioritate și schimbarea statusului. Trecerile permise și nota le verifică
/// <see cref="Report.ChangeStatus"/>; serviciul încarcă raportul, cere schimbarea și o salvează.
/// </summary>
public sealed class ModerationService(AppDbContext db, ReportQueryService queries, TimeProvider time)
{
    /// <summary>
    /// Toate rapoartele (opțional doar un status), cu prioritatea calculată acum; sortate după prioritate
    /// descrescător, apoi cele mai noi primele (ca mock-ul). Prioritatea depinde de confirmări, care se schimbă des,
    /// deci nu se salvează în bază.
    /// </summary>
    public async Task<IReadOnlyList<ModerationReportDto>> ListAsync(string? status, Viewer viewer, CancellationToken ct)
    {
        ReportStatus? filter = string.IsNullOrEmpty(status) ? null : ParseStatus(status);
        var reports = await queries.AllAsync(filter, viewer, ct);
        return reports
            .Select(r => new ModerationReportDto(r, PriorityCalculator.Calculate(r.Confidence, r.Confirmations)))
            .OrderByDescending(r => r.Priority)
            .ThenByDescending(r => r.CreatedAt)
            .ThenBy(r => r.Id) // aceeași ordine la fiecare cerere, chiar și la egalitate
            .ToList();
    }

    /// <summary>
    /// Schimbă statusul (409 InvalidTransition dacă trecerea nu e permisă, 400 NoteTooLong); null dacă raportul nu
    /// există (→ 404). Întoarce raportul actualizat, cu istoricul și nota.
    /// </summary>
    public async Task<ReportDto?> ChangeStatusAsync(Guid reportId, ChangeStatusRequest request, Viewer viewer,
        CancellationToken ct)
    {
        var status = ParseStatus(request.Status);
        var report = await db.Reports.SingleOrDefaultAsync(r => r.Id == reportId, ct);
        if (report is null) return null;

        report.ChangeStatus(status, request.Note, changedById: viewer.UserId, time.UtcNowToTheMillisecond());
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Alt moderator a schimbat statusul între citirea și salvarea noastră (versiunea rândului, xmin, nu mai
            // e aceeași). Decizia noastră s-a luat pe un status vechi, deci o refuzăm; frontend-ul reîncarcă lista.
            throw new DomainException("InvalidTransition", 409,
                "Raportul a fost modificat între timp de altcineva. Reîncarcă lista.");
        }
        return await queries.ByIdAsync(reportId, viewer, ct);
    }

    private static ReportStatus ParseStatus(string? code) =>
        ReportStatusRules.TryParse(code, out var status)
            ? status
            : throw new DomainException("InvalidStatus", 400, "Status necunoscut.");
}
