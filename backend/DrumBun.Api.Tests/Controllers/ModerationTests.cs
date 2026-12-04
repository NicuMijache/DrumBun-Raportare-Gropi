using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using DrumBun.Api.Services;
using DrumBun.Api.Tests.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace DrumBun.Api.Tests.Controllers;

/// <summary>
/// Moderarea, cu cazurile din mock.test.ts (NotModerator, lista sortată după prioritate, filtrul, InvalidTransition,
/// nota în istoric) plus vizibilitatea notei și doi moderatori care schimbă același raport în același timp.
/// Statusurile se schimbă doar pe rapoarte create de test, ca gropile demo să rămână neatinse.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class ModerationTests(DrumBunFactory factory) : IAsyncLifetime
{
    private readonly List<string> _emails = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ids = await db.Users.Where(u => _emails.Contains(u.Email!)).Select(u => u.Id).ToListAsync();
            await db.Reports.Where(r => ids.Contains(r.AuthorId)).ExecuteDeleteAsync();
        }
        foreach (var email in _emails) await TestAccounts.DeleteAsync(factory, email);
        factory.Detector.Score = 0.9;
    }

    private Task<HttpClient> ModeratorAsync() =>
        TestAccounts.LoggedInClientAsync(factory, TestAccounts.Moderator.Email, TestAccounts.Moderator.Password);

    private async Task<(AppUser User, HttpClient Client)> NewCitizenAsync()
    {
        var user = await TestAccounts.CreateAsync(factory);
        _emails.Add(user.Email!);
        return (user, await TestAccounts.LoggedInClientAsync(factory, user.Email!, TestAccounts.Password));
    }

    /// <summary>Un raport nou al unui cetățean nou; statusul inițial vine din scorul detectorului de test.</summary>
    private async Task<(ReportDto Report, HttpClient Author)> NewReportAsync(double score)
    {
        var (_, author) = await NewCitizenAsync();
        factory.Detector.Score = score;
        var photo = new ByteArrayContent(PhotoRulesTests.Jpeg);
        photo.Headers.ContentType = new("image/jpeg");
        var response = await author.PostAsync("/api/reports", new MultipartFormDataContent
        {
            { photo, "photo", "groapa.jpg" },
            { new StringContent("44.3191"), "lat" },
            { new StringContent("23.7965"), "lng" },
        });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return ((await response.Content.ReadFromJsonAsync<ReportDto>(TestJson.Options))!, author);
    }

    private static Task<HttpResponseMessage> ChangeAsync(HttpClient client, Guid id, string status, string? note = null) =>
        client.PostAsJsonAsync($"/api/moderation/reports/{id}/status", new { status, note });

    private static async Task<ReportDto> ReportAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ReportDto>(TestJson.Options))!;
    }

    private static async Task AssertErrorAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty(code, out _), $"lipsește codul {code}");
    }

    private async Task<int> CountInDatabaseAsync(ReportStatus? status = null)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Reports.CountAsync(r => status == null || r.Status == status);
    }

    // ---- accesul ----

    [Fact]
    public async Task Requires_login()
    {
        var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/moderation/reports")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await ChangeAsync(client, Guid.NewGuid(), "verificat")).StatusCode);
    }

    [Fact]
    public async Task A_citizen_gets_403_NotModerator()
    {
        var demo = await TestAccounts.LoggedInClientAsync(factory, TestAccounts.Demo.Email, TestAccounts.Demo.Password);
        await AssertErrorAsync(await demo.GetAsync("/api/moderation/reports"), HttpStatusCode.Forbidden, "NotModerator");
        await AssertErrorAsync(await ChangeAsync(demo, Guid.NewGuid(), "verificat"), HttpStatusCode.Forbidden, "NotModerator");
    }

    // ---- lista ----

    [Fact]
    public async Task The_moderator_gets_every_report_sorted_by_priority_then_newest()
    {
        var list = await (await ModeratorAsync())
            .GetFromJsonAsync<List<ModerationReportDto>>("/api/moderation/reports", TestJson.Options);

        Assert.Equal(await CountInDatabaseAsync(), list!.Count);
        Assert.Contains(list, r => r.Status == ReportStatus.Rejected); // și respinsele
        Assert.All(list, r => Assert.Equal(PriorityCalculator.Calculate(r.Confidence, r.Confirmations), r.Priority));
        for (var i = 1; i < list.Count; i++)
        {
            var (before, after) = (list[i - 1], list[i]);
            Assert.True(before.Priority > after.Priority
                        || (before.Priority == after.Priority && before.CreatedAt >= after.CreatedAt),
                $"ordinea greșită la poziția {i}");
        }
    }

    [Theory]
    [InlineData("in_verificare", ReportStatus.Pending)]
    [InlineData("verificat", ReportStatus.Verified)]
    [InlineData("in_reparatie", ReportStatus.InRepair)]
    [InlineData("reparat", ReportStatus.Repaired)]
    [InlineData("respins", ReportStatus.Rejected)]
    public async Task The_status_filter_returns_only_that_status(string code, ReportStatus status)
    {
        var list = await (await ModeratorAsync())
            .GetFromJsonAsync<List<ModerationReportDto>>($"/api/moderation/reports?status={code}", TestJson.Options);

        Assert.NotEmpty(list!);
        Assert.All(list!, r => Assert.Equal(status, r.Status));
        Assert.Equal(await CountInDatabaseAsync(status), list!.Count);
    }

    [Fact]
    public async Task An_empty_filter_means_all_and_an_unknown_one_is_400()
    {
        var moderator = await ModeratorAsync();
        var all = await moderator.GetFromJsonAsync<List<ModerationReportDto>>("/api/moderation/reports?status=", TestJson.Options);
        Assert.Equal(await CountInDatabaseAsync(), all!.Count);

        await AssertErrorAsync(await moderator.GetAsync("/api/moderation/reports?status=Pending"),
            HttpStatusCode.BadRequest, "InvalidStatus");
    }

    [Fact]
    public async Task Priority_follows_the_confirmations()
    {
        var (report, _) = await NewReportAsync(score: 0.5); // 50 × 0,5 = 25
        var (_, other) = await NewCitizenAsync();
        await other.PostAsync($"/api/reports/{report.Id}/confirm", null); // + 50 × 1/20 = 2,5 → 27,5 → 28

        var list = await (await ModeratorAsync())
            .GetFromJsonAsync<List<ModerationReportDto>>("/api/moderation/reports?status=in_verificare", TestJson.Options);

        var item = list!.Single(r => r.Id == report.Id);
        Assert.Equal((1, 28), (item.Confirmations, item.Priority)); // 0,5 se rotunjește în sus, ca în JavaScript
    }

    // ---- schimbarea statusului ----

    [Fact]
    public async Task Only_allowed_transitions_and_the_note_stays_in_the_history()
    {
        var (report, _) = await NewReportAsync(score: 0.5);
        var moderator = await ModeratorAsync();

        await AssertErrorAsync(await ChangeAsync(moderator, report.Id, "reparat"), HttpStatusCode.Conflict, "InvalidTransition");

        var updated = await ReportAsync(await ChangeAsync(moderator, report.Id, "verificat", "  Verificată pe teren.  "));
        Assert.Equal(ReportStatus.Verified, updated.Status);
        var last = updated.StatusHistory[^1];
        Assert.Equal((ReportStatus.Verified, "Verificată pe teren."), (last.Status, last.Note));
        Assert.True(last.At >= report.CreatedAt);

        // În bază se știe ce moderator a decis, dar răspunsul nu îl trimite.
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var moderatorId = await db.Users.Where(u => u.Email == TestAccounts.Moderator.Email).Select(u => u.Id).SingleAsync();
        var entry = await db.ReportStatusHistory.Where(h => h.ReportId == report.Id).OrderBy(h => h.Id).LastAsync();
        Assert.Equal(moderatorId, entry.ChangedById);
    }

    [Fact]
    public async Task The_whole_path_to_repaired_works_and_repaired_is_final()
    {
        var (report, _) = await NewReportAsync(score: 0.9); // verificat automat
        var moderator = await ModeratorAsync();

        await ReportAsync(await ChangeAsync(moderator, report.Id, "in_reparatie"));
        var repaired = await ReportAsync(await ChangeAsync(moderator, report.Id, "reparat", "Reparată."));

        Assert.Equal(
            [ReportStatus.Pending, ReportStatus.Verified, ReportStatus.InRepair, ReportStatus.Repaired],
            repaired.StatusHistory.Select(h => h.Status));
        await AssertErrorAsync(await ChangeAsync(moderator, report.Id, "verificat"), HttpStatusCode.Conflict, "InvalidTransition");
    }

    [Fact]
    public async Task A_wrong_rejection_can_be_undone_and_the_report_returns_to_the_map()
    {
        var (report, author) = await NewReportAsync(score: 0.1); // respins de detector
        var moderator = await ModeratorAsync();

        var approved = await ReportAsync(await ChangeAsync(moderator, report.Id, "verificat", "Era o groapă."));

        Assert.Equal(ReportStatus.Verified, approved.Status);
        var map = await author.GetStringAsync("/api/reports?bbox=23.79,44.31,23.80,44.33");
        Assert.Contains(report.Id.ToString(), map);
    }

    [Fact]
    public async Task The_note_is_seen_only_by_the_author_and_moderators()
    {
        var (report, author) = await NewReportAsync(score: 0.5);
        var moderator = await ModeratorAsync();
        await ReportAsync(await ChangeAsync(moderator, report.Id, "verificat", "Notă pentru autor."));
        var (_, stranger) = await NewCitizenAsync();

        async Task<string?> LastNoteSeenBy(HttpClient client) =>
            (await client.GetFromJsonAsync<ReportDto>($"/api/reports/{report.Id}", TestJson.Options))!.StatusHistory[^1].Note;

        Assert.Equal("Notă pentru autor.", await LastNoteSeenBy(author));
        Assert.Equal("Notă pentru autor.", await LastNoteSeenBy(moderator));
        Assert.Null(await LastNoteSeenBy(stranger));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task An_empty_note_is_saved_as_null(string? note)
    {
        var (report, _) = await NewReportAsync(score: 0.5);
        var updated = await ReportAsync(await ChangeAsync(await ModeratorAsync(), report.Id, "respins", note));
        Assert.Null(updated.StatusHistory[^1].Note);
    }

    [Fact]
    public async Task A_note_over_300_characters_is_refused_and_nothing_changes()
    {
        var (report, author) = await NewReportAsync(score: 0.5);
        var moderator = await ModeratorAsync();

        await AssertErrorAsync(await ChangeAsync(moderator, report.Id, "verificat", new string('a', 301)),
            HttpStatusCode.BadRequest, "NoteTooLong");

        var unchanged = await author.GetFromJsonAsync<ReportDto>($"/api/reports/{report.Id}", TestJson.Options);
        Assert.Equal(ReportStatus.Pending, unchanged!.Status);
        Assert.Single(unchanged.StatusHistory);
    }

    [Theory]
    [InlineData("Verified")]
    [InlineData("necunoscut")]
    [InlineData(null)]
    public async Task An_unknown_status_is_400_InvalidStatus(string? status)
    {
        var (report, _) = await NewReportAsync(score: 0.5);
        var response = await (await ModeratorAsync())
            .PostAsJsonAsync($"/api/moderation/reports/{report.Id}/status", new { status });
        await AssertErrorAsync(response, HttpStatusCode.BadRequest, "InvalidStatus");
    }

    [Theory]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    [InlineData("nu-e-guid")]
    public async Task An_unknown_report_is_404(string id)
    {
        var response = await (await ModeratorAsync())
            .PostAsJsonAsync($"/api/moderation/reports/{id}/status", new { status = "verificat" });
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ---- doi moderatori în același timp ----

    /// <summary>Rulează o acțiune chiar înainte ca serviciul testat să salveze: „alt moderator a fost mai rapid”.</summary>
    private sealed class BeforeSave(Func<Task> otherRequest) : SaveChangesInterceptor
    {
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
        {
            await otherRequest();
            return result;
        }
    }

    [Fact]
    public async Task Two_moderators_at_once_the_second_gets_409_and_nothing_mixes()
    {
        var (report, author) = await NewReportAsync(score: 0.9); // verificat
        using var scope = factory.Services.CreateScope();
        var moderatorId = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .Where(u => u.Email == TestAccounts.Moderator.Email).Select(u => u.Id).SingleAsync();
        var viewer = new Viewer(moderatorId, IsModerator: true);

        // Amândoi văd „verificat”. Primul îl trece „în reparație”, apoi al doilea încearcă „respins”
        // (permis din „verificat”, dar nu și din „în reparație”).
        async Task FirstModerator()
        {
            using var other = factory.Services.CreateScope();
            await other.ServiceProvider.GetRequiredService<ModerationService>()
                .ChangeStatusAsync(report.Id, new ChangeStatusRequest("in_reparatie", null), viewer, CancellationToken.None);
        }

        var connection = factory.Services.GetRequiredService<IConfiguration>().GetConnectionString("DrumBun");
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(connection, npgsql => npgsql.UseNetTopologySuite())
            .AddInterceptors(new BeforeSave(FirstModerator))
            .Options);
        var second = new ModerationService(db, new ReportQueryService(db), TimeProvider.System);

        var error = await Assert.ThrowsAsync<DomainException>(() =>
            second.ChangeStatusAsync(report.Id, new ChangeStatusRequest("respins", null), viewer, CancellationToken.None));
        Assert.Equal(("InvalidTransition", 409), (error.Code, error.StatusCode));

        // A rămas doar decizia primului moderator.
        var saved = await author.GetFromJsonAsync<ReportDto>($"/api/reports/{report.Id}", TestJson.Options);
        Assert.Equal(ReportStatus.InRepair, saved!.Status);
        Assert.Equal([ReportStatus.Pending, ReportStatus.Verified, ReportStatus.InRepair],
            saved.StatusHistory.Select(h => h.Status));
    }
}
