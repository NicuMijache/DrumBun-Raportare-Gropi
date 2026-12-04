using System.Net;
using System.Net.Http.Json;
using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Storage;
using DrumBun.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;

namespace DrumBun.Api.Tests.Services;

/// <summary>
/// Ștergerea rapoartelor respinse la 24 h după ultima respingere (ca mock-ul și deletionTime din frontend), pe
/// baza drumbun_test, cu un ceas fals: „acum” îl alege testul, fără să aștepte 24 de ore.
/// Ștergerea atinge și respinsele demo, deci la final gropile demo se refac.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class RejectedReportsCleanupTests(DrumBunFactory factory) : IAsyncLifetime
{
    private static readonly TimeSpan Day = TimeSpan.FromHours(24);
    private static readonly TimeSpan Ms = TimeSpan.FromMilliseconds(1);

    private readonly List<string> _emails = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        using (var scope = factory.Services.CreateScope())
            await DbSeeder.ResetReportsAsync(scope.ServiceProvider); // șterge tot și refacem cele 30 de gropi demo
        foreach (var email in _emails) await TestAccounts.DeleteAsync(factory, email);
        factory.Detector.Score = 0.9;
    }

    private async Task<AppUser> NewUserAsync()
    {
        var user = await TestAccounts.CreateAsync(factory);
        _emails.Add(user.Email!);
        return user;
    }

    /// <summary>Rulează ștergerea ca și cum acum ar fi <paramref name="now"/>.</summary>
    private async Task<int> CleanupAtAsync(DateTime now)
    {
        using var scope = factory.Services.CreateScope();
        var cleanup = Cleanup(scope, now);
        return await cleanup.DeleteExpiredAsync(CancellationToken.None);
    }

    private static RejectedReportsCleanup Cleanup(IServiceScope scope, DateTime now) => new(
        scope.ServiceProvider.GetRequiredService<AppDbContext>(),
        scope.ServiceProvider.GetRequiredService<IPhotoStorage>(),
        new FakeTimeProvider(new DateTimeOffset(now)),
        NullLogger<RejectedReportsCleanup>.Instance);

    /// <summary>Salvează direct în bază un raport construit de test (cu orele alese de test).</summary>
    private async Task<Guid> SaveAsync(Report report)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Reports.Add(report);
        await db.SaveChangesAsync();
        return report.Id;
    }

    private async Task<bool> ExistsAsync(Guid id)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Reports.AnyAsync(r => r.Id == id);
    }

    private static Report NewReport(string authorId, ReportStatus status, DateTime at) =>
        Report.Create(authorId, 44.3191, 23.7965, null, "/mock/test.jpg", 0.5, status, null, at);

    private static DateTime Now()
    {
        var now = DateTime.UtcNow;
        return now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond));
    }

    [Fact]
    public async Task A_rejected_report_is_deleted_exactly_24_hours_later_with_its_photo()
    {
        var user = await NewUserAsync();
        var client = await TestAccounts.LoggedInClientAsync(factory, user.Email!, TestAccounts.Password);
        factory.Detector.Score = 0.1; // respins de detector
        var photo = new ByteArrayContent(PhotoRulesTests.Jpeg);
        photo.Headers.ContentType = new("image/jpeg");
        var response = await client.PostAsync("/api/reports", new MultipartFormDataContent
        {
            { photo, "photo", "groapa.jpg" }, { new StringContent("44.3191"), "lat" }, { new StringContent("23.7965"), "lng" },
        });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var report = (await response.Content.ReadFromJsonAsync<ReportDto>(TestJson.Options))!;
        var rejectedAt = report.StatusHistory[^1].At;
        var photoFile = Path.Combine(factory.PhotosFolder, Path.GetFileName(report.PhotoUrl));
        Assert.True(File.Exists(photoFile));

        await CleanupAtAsync(rejectedAt + Day - Ms); // cu o milisecundă înainte: încă există
        Assert.True(await ExistsAsync(report.Id));
        Assert.True(File.Exists(photoFile));

        await CleanupAtAsync(rejectedAt + Day); // exact la 24 h: se șterge, cu tot cu poză
        Assert.False(await ExistsAsync(report.Id));
        Assert.False(File.Exists(photoFile));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/reports/{report.Id}")).StatusCode);
    }

    [Fact]
    public async Task History_and_confirmations_are_deleted_too()
    {
        var (author, confirmer) = (await NewUserAsync(), await NewUserAsync());
        var t = Now();
        var report = NewReport(author.Id, ReportStatus.Pending, t);
        report.Confirm(confirmer.Id, t);
        report.ChangeStatus(ReportStatus.Rejected, "Nu e o groapă.", null, t.AddHours(1)); // moderatorul a respins
        var id = await SaveAsync(report);

        await CleanupAtAsync(t.AddHours(1) + Day);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.False(await db.Reports.AnyAsync(r => r.Id == id));
        Assert.False(await db.ReportStatusHistory.AnyAsync(h => h.ReportId == id));
        Assert.False(await db.ReportConfirmations.AnyAsync(c => c.ReportId == id));
    }

    [Fact]
    public async Task The_24_hours_count_from_the_last_rejection()
    {
        // Respins de detector, aprobat de moderator după 10 h, respins din nou după încă 10 h.
        var author = await NewUserAsync();
        var t = Now();
        var report = NewReport(author.Id, ReportStatus.Rejected, t);
        report.ChangeStatus(ReportStatus.Verified, null, null, t.AddHours(10));
        report.ChangeStatus(ReportStatus.Rejected, null, null, t.AddHours(20));
        var id = await SaveAsync(report);

        await CleanupAtAsync(t + Day); // 24 h de la prima respingere: nu contează
        Assert.True(await ExistsAsync(id));

        await CleanupAtAsync(t.AddHours(20) + Day); // 24 h de la ultima
        Assert.False(await ExistsAsync(id));
    }

    [Fact]
    public async Task Only_rejected_reports_are_deleted_however_old_the_others_are()
    {
        var author = await NewUserAsync();
        var t = Now();
        var undone = NewReport(author.Id, ReportStatus.Rejected, t); // respins, apoi aprobat: rămâne
        undone.ChangeStatus(ReportStatus.Verified, "Respingere greșită.", null, t.AddHours(1));
        var undoneId = await SaveAsync(undone);

        int CountWhere(Func<ReportStatus, bool> keep)
        {
            using var scope = factory.Services.CreateScope();
            return scope.ServiceProvider.GetRequiredService<AppDbContext>().Reports.AsEnumerable().Count(r => keep(r.Status));
        }
        var others = CountWhere(s => s != ReportStatus.Rejected);
        Assert.True(CountWhere(s => s == ReportStatus.Rejected) > 0); // respinsele demo (cu poze /mock/..., nu ale noastre)

        var deleted = await CleanupAtAsync(t.AddDays(1000));

        Assert.True(deleted > 0);
        Assert.Equal(0, CountWhere(s => s == ReportStatus.Rejected));
        Assert.Equal(others, CountWhere(s => s != ReportStatus.Rejected));
        Assert.True(await ExistsAsync(undoneId));
    }

    [Fact]
    public async Task A_report_approved_just_before_the_deletion_is_kept()
    {
        // Job-ul l-a găsit expirat, dar până să-l șteargă, un moderator l-a aprobat: DELETE verifică din nou condiția.
        var author = await NewUserAsync();
        var t = Now();
        var id = await SaveAsync(NewReport(author.Id, ReportStatus.Rejected, t));
        var now = t + Day;

        using var scope = factory.Services.CreateScope();
        var cleanup = Cleanup(scope, now);
        var expired = (await cleanup.FindExpiredAsync(now - RejectedReportsCleanup.Lifetime, CancellationToken.None))
            .Single(r => r.Id == id);

        using (var other = factory.Services.CreateScope())
        {
            var db = other.ServiceProvider.GetRequiredService<AppDbContext>();
            var report = await db.Reports.SingleAsync(r => r.Id == id);
            report.ChangeStatus(ReportStatus.Verified, null, null, now);
            await db.SaveChangesAsync();
        }

        Assert.False(await cleanup.TryDeleteAsync(expired, now - RejectedReportsCleanup.Lifetime, CancellationToken.None));
        Assert.True(await ExistsAsync(id));
    }
}
