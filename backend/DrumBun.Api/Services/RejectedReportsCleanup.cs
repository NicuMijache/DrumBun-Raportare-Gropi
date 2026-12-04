using System.Linq.Expressions;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace DrumBun.Api.Services;

/// <summary>Ștergerea rapoartelor respinse expirate (o rulare). Interfața lasă job-ul să fie testat separat.</summary>
public interface IRejectedReportsCleanup
{
    /// <summary>Șterge rapoartele respinse de cel puțin 24 h; întoarce câte a șters.</summary>
    Task<int> DeleteExpiredAsync(CancellationToken ct);
}

/// <summary>Un raport respins expirat, găsit pentru ștergere.</summary>
public sealed record ExpiredReport(Guid Id, string PhotoUrl);

/// <summary>
/// Rapoartele respinse se șterg la 24 h după <b>ultima</b> respingere (REJECTED_TTL_HOURS din frontend; un raport
/// aprobat și apoi respins din nou primește iar 24 h), cu tot cu istoricul și confirmările (cascadă în bază) și poza.
/// </summary>
public sealed class RejectedReportsCleanup(
    AppDbContext db, IPhotoStorage photos, TimeProvider time, ILogger<RejectedReportsCleanup> log)
    : IRejectedReportsCleanup
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    public async Task<int> DeleteExpiredAsync(CancellationToken ct)
    {
        // Expiră tot ce a fost respins ultima dată la cel mult „acum − 24 h” (ca deletionTime ≤ acum din frontend).
        var cutoff = time.GetUtcNow().UtcDateTime - Lifetime;
        var deleted = 0;
        foreach (var report in await FindExpiredAsync(cutoff, ct))
            if (await TryDeleteAsync(report, cutoff, ct)) deleted++;
        return deleted;
    }

    public async Task<IReadOnlyList<ExpiredReport>> FindExpiredAsync(DateTime cutoff, CancellationToken ct) =>
        await db.Reports.Where(IsExpired(cutoff)).Select(r => new ExpiredReport(r.Id, r.PhotoUrl)).ToListAsync(ct);

    /// <summary>
    /// Șterge raportul doar dacă e încă expirat în clipa ștergerii: condiția se verifică din nou în aceeași comandă
    /// DELETE. Dacă între timp un moderator l-a aprobat, nu se mai șterge (false).
    /// </summary>
    public async Task<bool> TryDeleteAsync(ExpiredReport report, DateTime cutoff, CancellationToken ct)
    {
        var rows = await db.Reports.Where(r => r.Id == report.Id).Where(IsExpired(cutoff)).ExecuteDeleteAsync(ct);
        if (rows == 0) return false;

        try
        {
            await photos.DeleteAsync(report.PhotoUrl, ct);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // Raportul e deja șters; o poză rămasă pe disc nu strică nimic, dar o semnalăm.
            log.LogWarning(e, "Poza {PhotoUrl} a raportului șters {ReportId} nu s-a putut șterge.", report.PhotoUrl, report.Id);
        }
        return true;
    }

    /// <summary>Respins acum, iar ultima respingere din istoric e la cel mult <paramref name="cutoff"/>.</summary>
    private static Expression<Func<Report, bool>> IsExpired(DateTime cutoff) => r =>
        r.Status == ReportStatus.Rejected
        && r.StatusHistory.Where(h => h.Status == ReportStatus.Rejected).Max(h => h.At) <= cutoff;
}
