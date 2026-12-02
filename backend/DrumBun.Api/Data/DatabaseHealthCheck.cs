using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace DrumBun.Api.Data;

/// <summary>Verifică dacă aplicația se poate conecta la baza de date (folosit de GET /api/health).</summary>
public sealed class DatabaseHealthCheck(AppDbContext db) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context, CancellationToken cancellationToken = default) =>
        await db.Database.CanConnectAsync(cancellationToken)
            ? HealthCheckResult.Healthy()
            : HealthCheckResult.Unhealthy("Baza de date nu răspunde.");
}
