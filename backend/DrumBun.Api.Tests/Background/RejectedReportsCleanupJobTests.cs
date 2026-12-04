using DrumBun.Api.Background;
using DrumBun.Api.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;

namespace DrumBun.Api.Tests.Background;

/// <summary>
/// Când rulează job-ul: la pornire și apoi la fiecare interval, cu ceas fals (FakeTimeProvider), deci testul nu
/// așteaptă 10 minute reale. Ștergerea propriu-zisă e înlocuită cu un numărător.
/// </summary>
public sealed class RejectedReportsCleanupJobTests
{
    /// <summary>Numără rulările; poate arunca o eroare la prima, ca să vedem că job-ul nu se oprește.</summary>
    private sealed class CountingCleanup(bool failFirst = false) : IRejectedReportsCleanup
    {
        private readonly SemaphoreSlim _calls = new(0);
        public int Calls;

        public Task<int> DeleteExpiredAsync(CancellationToken ct)
        {
            var call = Interlocked.Increment(ref Calls);
            _calls.Release();
            if (failFirst && call == 1) throw new InvalidOperationException("baza nu răspunde");
            return Task.FromResult(0);
        }

        /// <summary>Așteaptă încă o rulare (cel mult 5 s reale, ca un test greșit să nu blocheze rularea).</summary>
        public async Task NextCallAsync() =>
            Assert.True(await _calls.WaitAsync(TimeSpan.FromSeconds(5)), "job-ul n-a mai rulat");
    }

    private static RejectedReportsCleanupJob Job(IRejectedReportsCleanup cleanup, TimeProvider time)
    {
        var services = new ServiceCollection().AddSingleton(cleanup).BuildServiceProvider();
        return new RejectedReportsCleanupJob(services.GetRequiredService<IServiceScopeFactory>(),
            Options.Create(new RejectedCleanupOptions { IntervalMinutes = 10 }), time,
            NullLogger<RejectedReportsCleanupJob>.Instance);
    }

    [Fact]
    public async Task Runs_at_startup_and_then_every_interval()
    {
        var time = new FakeTimeProvider();
        var cleanup = new CountingCleanup();
        using var job = Job(cleanup, time);

        await job.StartAsync(CancellationToken.None);
        await cleanup.NextCallAsync(); // imediat la pornire

        time.Advance(TimeSpan.FromMinutes(9));
        await Task.Delay(200);
        Assert.Equal(1, cleanup.Calls); // încă nu a trecut intervalul

        time.Advance(TimeSpan.FromMinutes(1));
        await cleanup.NextCallAsync(); // la 10 minute

        time.Advance(TimeSpan.FromMinutes(10));
        await cleanup.NextCallAsync(); // și iar

        await job.StopAsync(CancellationToken.None);
        Assert.Equal(3, cleanup.Calls);
    }

    [Fact]
    public async Task An_error_does_not_stop_the_job()
    {
        var time = new FakeTimeProvider();
        var cleanup = new CountingCleanup(failFirst: true);
        using var job = Job(cleanup, time);

        await job.StartAsync(CancellationToken.None);
        await cleanup.NextCallAsync(); // prima rulare aruncă o eroare

        time.Advance(TimeSpan.FromMinutes(10));
        await cleanup.NextCallAsync(); // a doua rulare are loc oricum

        await job.StopAsync(CancellationToken.None);
        Assert.False(job.ExecuteTask?.IsFaulted ?? false);
    }
}
