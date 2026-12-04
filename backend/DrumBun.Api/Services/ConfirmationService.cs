using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DrumBun.Api.Services;

/// <summary>
/// „Am văzut-o și eu”: confirmarea unei gropi și retragerea ei. Regulile (autorul nu confirmă, doar gropile active)
/// stau în <see cref="Report"/>; serviciul încarcă raportul, cere schimbarea și o salvează.
/// </summary>
public sealed class ConfirmationService(AppDbContext db, TimeProvider time)
{
    /// <summary>Confirmă groapa; null dacă raportul nu există sau nu e vizibil pentru utilizator (→ 404).</summary>
    public async Task<ConfirmationStateDto?> ConfirmAsync(Guid reportId, Viewer viewer, CancellationToken ct)
    {
        if (await LoadVisibleAsync(reportId, viewer, ct) is not { } report) return null;

        report.Confirm(viewer.UserId, time.UtcNowToTheMillisecond()); // 403 OwnReport / 409 StatusNotConfirmable
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Două cereri simultane ale aceleiași persoane (ex. dublu-click): cheia primară (ReportId, UserId) a
            // lăsat să treacă doar prima. Confirmarea există, deci rezultatul e același: nu e o eroare.
        }
        return await StateAsync(reportId, viewer, ct);
    }

    /// <summary>Retrage confirmarea (idempotent); null dacă raportul nu există sau nu e vizibil (→ 404).</summary>
    public async Task<ConfirmationStateDto?> UnconfirmAsync(Guid reportId, Viewer viewer, CancellationToken ct)
    {
        if (await LoadVisibleAsync(reportId, viewer, ct) is not { } report) return null;

        report.Unconfirm(viewer.UserId);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // O cerere simultană a șters deja aceeași confirmare: rezultatul dorit e atins.
        }
        return await StateAsync(reportId, viewer, ct);
    }

    /// <summary>Raportul cu confirmările lui, urmărit de EF (ca schimbările să se salveze).</summary>
    private async Task<Report?> LoadVisibleAsync(Guid reportId, Viewer viewer, CancellationToken ct)
    {
        var report = await db.Reports.Include(r => r.Confirmations).SingleOrDefaultAsync(r => r.Id == reportId, ct);
        // Un respins al altcuiva „nu există” nici aici, ca la GET /api/reports/{id}.
        return report is not null && report.IsVisibleTo(viewer.UserId, viewer.IsModerator) ? report : null;
    }

    /// <summary>Starea proaspătă din bază (include și confirmările făcute între timp de alții).</summary>
    private async Task<ConfirmationStateDto> StateAsync(Guid reportId, Viewer viewer, CancellationToken ct)
    {
        var confirmations = db.ReportConfirmations.Where(c => c.ReportId == reportId);
        return new ConfirmationStateDto(
            await confirmations.CountAsync(ct),
            await confirmations.AnyAsync(c => c.UserId == viewer.UserId, ct));
    }
}
