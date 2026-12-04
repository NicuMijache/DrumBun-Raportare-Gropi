using DrumBun.Api.Services;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Background;

/// <summary>Cât de des rulează ștergerea (secțiunea „RejectedCleanup” din appsettings.json).</summary>
public sealed class RejectedCleanupOptions
{
    public const string Section = "RejectedCleanup";

    public double IntervalMinutes { get; set; } = 10;
}

/// <summary>
/// Job-ul de fundal: la pornirea API-ului și apoi la fiecare <see cref="RejectedCleanupOptions.IntervalMinutes"/>
/// minute, șterge rapoartele respinse expirate (<see cref="IRejectedReportsCleanup"/>). Un raport poate deci rămâne cel
/// mult un interval după cele 24 h; frontend-ul arată atunci „Se șterge automat în mai puțin de o oră”.
/// Timpul vine din TimeProvider, ca testele să poată „da ceasul înainte” fără să aștepte.
/// </summary>
public sealed class RejectedReportsCleanupJob(
    IServiceScopeFactory scopes, IOptions<RejectedCleanupOptions> options, TimeProvider time,
    ILogger<RejectedReportsCleanupJob> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(options.Value.IntervalMinutes), time);
        do
        {
            await RunOnceAsync(stoppingToken);
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RunOnceAsync(CancellationToken ct)
    {
        try
        {
            // Job-ul trăiește cât aplicația, iar AppDbContext e „scoped”: fiecare rulare își face propriul scope.
            using var scope = scopes.CreateScope();
            var deleted = await scope.ServiceProvider.GetRequiredService<IRejectedReportsCleanup>().DeleteExpiredAsync(ct);
            if (deleted > 0) log.LogInformation("S-au șters {Count} rapoarte respinse expirate.", deleted);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // aplicația se oprește
        }
        catch (Exception e)
        {
            // O eroare (ex. baza indisponibilă) nu oprește job-ul: se încearcă din nou la următoarea rulare.
            log.LogError(e, "Ștergerea rapoartelor respinse a eșuat; se reîncearcă la următoarea rulare.");
        }
    }
}
