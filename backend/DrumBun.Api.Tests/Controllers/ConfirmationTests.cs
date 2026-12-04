using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using DrumBun.Api.Tests.Services;
using DrumBun.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace DrumBun.Api.Tests.Controllers;

/// <summary>
/// „Am văzut-o și eu”: POST / DELETE /api/reports/{id}/confirm, cu regulile din mock.test.ts (OwnReport,
/// StatusNotConfirmable, o confirmare de persoană, retragerea) plus vizibilitatea respinselor și cererile simultane.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class ConfirmationTests(DrumBunFactory factory) : IAsyncLifetime
{
    private const string Craiova = "23.5,44.1,24.1,44.5";

    private readonly List<string> _emails = [];

    public Task InitializeAsync()
    {
        factory.Detector.Score = 0.9;
        return Task.CompletedTask;
    }

    public async Task DisposeAsync()
    {
        // Ștergerea conturilor șterge și confirmările lor (cascadă); rapoartele lor se șterg înainte.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ids = await db.Users.Where(u => _emails.Contains(u.Email!)).Select(u => u.Id).ToListAsync();
            await db.Reports.Where(r => ids.Contains(r.AuthorId)).ExecuteDeleteAsync();
        }
        foreach (var email in _emails) await TestAccounts.DeleteAsync(factory, email);
    }

    private async Task<(AppUser User, HttpClient Client)> NewCitizenAsync()
    {
        var user = await TestAccounts.CreateAsync(factory);
        _emails.Add(user.Email!);
        return (user, await TestAccounts.LoggedInClientAsync(factory, user.Email!, TestAccounts.Password));
    }

    private static async Task<List<ReportPropertiesDto>> MapAsync(HttpClient client)
    {
        using var json = JsonDocument.Parse(await client.GetStringAsync($"/api/reports?bbox={Craiova}"));
        return json.RootElement.GetProperty("features").EnumerateArray()
            .Select(f => f.GetProperty("properties").Deserialize<ReportPropertiesDto>(TestJson.Options)!)
            .ToList();
    }

    private static async Task<ConfirmationStateDto> StateAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ConfirmationStateDto>(TestJson.Options))!;
    }

    private static async Task AssertErrorAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty(code, out _), $"lipsește codul {code}");
    }

    /// <summary>Un raport respins al altcuiva (din gropile demo).</summary>
    private async Task<Guid> OthersRejectedAsync(string userId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Reports.Where(r => r.Status == ReportStatus.Rejected && r.AuthorId != userId)
            .Select(r => r.Id).FirstAsync();
    }

    [Fact]
    public async Task Requires_login()
    {
        var client = factory.CreateClient();
        var id = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync($"/api/reports/{id}/confirm", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.DeleteAsync($"/api/reports/{id}/confirm")).StatusCode);
    }

    [Fact]
    public async Task A_person_confirms_once_and_can_take_it_back()
    {
        var (_, client) = await NewCitizenAsync();
        var target = (await MapAsync(client)).First(r => r.Status == ReportStatus.Verified && !r.IsMine);

        var first = await StateAsync(await client.PostAsync($"/api/reports/{target.Id}/confirm", null));
        Assert.Equal(new ConfirmationStateDto(target.Confirmations + 1, true), first);

        var again = await StateAsync(await client.PostAsync($"/api/reports/{target.Id}/confirm", null));
        Assert.Equal(first, again); // a doua oară nu mai crește

        // Starea se vede și la citirea raportului.
        var report = await client.GetFromJsonAsync<ReportDto>($"/api/reports/{target.Id}", TestJson.Options);
        Assert.Equal((target.Confirmations + 1, true), (report!.Confirmations, report.ConfirmedByMe));

        var undone = await StateAsync(await client.DeleteAsync($"/api/reports/{target.Id}/confirm"));
        Assert.Equal(new ConfirmationStateDto(target.Confirmations, false), undone);

        var undoneAgain = await StateAsync(await client.DeleteAsync($"/api/reports/{target.Id}/confirm"));
        Assert.Equal(undone, undoneAgain); // DELETE e idempotent
    }

    [Fact]
    public async Task The_author_cannot_confirm_their_own_pothole()
    {
        var (_, client) = await NewCitizenAsync();
        var created = await client.PostAsync("/api/reports", ReportForm());
        var mine = (await created.Content.ReadFromJsonAsync<ReportDto>(TestJson.Options))!;

        await AssertErrorAsync(await client.PostAsync($"/api/reports/{mine.Id}/confirm", null),
            HttpStatusCode.Forbidden, "OwnReport");
        // Retragerea nu are ce retrage, dar nu e o eroare.
        Assert.Equal(new ConfirmationStateDto(0, false),
            await StateAsync(await client.DeleteAsync($"/api/reports/{mine.Id}/confirm")));
    }

    [Fact]
    public async Task A_repaired_pothole_cannot_be_confirmed()
    {
        var (_, client) = await NewCitizenAsync();
        var repaired = (await MapAsync(client)).First(r => r.Status == ReportStatus.Repaired && !r.IsMine);

        await AssertErrorAsync(await client.PostAsync($"/api/reports/{repaired.Id}/confirm", null),
            HttpStatusCode.Conflict, "StatusNotConfirmable");
    }

    [Fact]
    public async Task Others_rejected_reports_do_not_exist_for_a_citizen()
    {
        var (user, client) = await NewCitizenAsync();
        var rejected = await OthersRejectedAsync(user.Id);

        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync($"/api/reports/{rejected}/confirm", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"/api/reports/{rejected}/confirm")).StatusCode);
    }

    [Fact]
    public async Task A_moderator_sees_a_rejected_report_but_cannot_confirm_it()
    {
        var moderator = await TestAccounts.LoggedInClientAsync(
            factory, TestAccounts.Moderator.Email, TestAccounts.Moderator.Password);
        var rejected = await OthersRejectedAsync(userId: "");

        await AssertErrorAsync(await moderator.PostAsync($"/api/reports/{rejected}/confirm", null),
            HttpStatusCode.Conflict, "StatusNotConfirmable");
    }

    [Theory]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    [InlineData("nu-e-guid")]
    public async Task Unknown_reports_give_404(string id)
    {
        var (_, client) = await NewCitizenAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync($"/api/reports/{id}/confirm", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"/api/reports/{id}/confirm")).StatusCode);
    }

    [Fact]
    public async Task Simultaneous_clicks_count_once()
    {
        // Ex. dublu-click: mai multe cereri ale aceleiași persoane, în același timp. Cheia primară din bază lasă
        // să treacă o singură confirmare, iar celelalte cereri primesc același răspuns, nu o eroare.
        var (_, client) = await NewCitizenAsync();
        var target = (await MapAsync(client)).First(r => r.Status == ReportStatus.Pending && !r.IsMine);

        var confirms = await Task.WhenAll(Enumerable.Range(0, 5)
            .Select(_ => client.PostAsync($"/api/reports/{target.Id}/confirm", null)));
        Assert.All(confirms, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var report = await client.GetFromJsonAsync<ReportDto>($"/api/reports/{target.Id}", TestJson.Options);
        Assert.Equal((target.Confirmations + 1, true), (report!.Confirmations, report.ConfirmedByMe));

        var deletes = await Task.WhenAll(Enumerable.Range(0, 5)
            .Select(_ => client.DeleteAsync($"/api/reports/{target.Id}/confirm")));
        Assert.All(deletes, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        report = await client.GetFromJsonAsync<ReportDto>($"/api/reports/{target.Id}", TestJson.Options);
        Assert.Equal((target.Confirmations, false), (report!.Confirmations, report.ConfirmedByMe));
    }

    /// <summary>Rulează o acțiune chiar înainte ca serviciul testat să salveze: „altă cerere a fost mai rapidă”.</summary>
    private sealed class BeforeSave(Func<Task> otherRequest) : SaveChangesInterceptor
    {
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
        {
            await otherRequest();
            return result;
        }
    }

    /// <summary>Un ConfirmationService al cărui context rulează <paramref name="otherRequest"/> înainte de salvare.</summary>
    private ConfirmationService ServiceRacingWith(Func<Task> otherRequest, out AppDbContext db)
    {
        var connection = factory.Services.GetRequiredService<IConfiguration>().GetConnectionString("DrumBun");
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(connection, npgsql => npgsql.UseNetTopologySuite())
            .AddInterceptors(new BeforeSave(otherRequest))
            .Options;
        db = new AppDbContext(options);
        return new ConfirmationService(db, TimeProvider.System);
    }

    /// <summary>Cererea „concurentă”, făcută normal, printr-un serviciu din aplicație.</summary>
    private async Task OtherRequestAsync(Func<ConfirmationService, Task> action)
    {
        using var scope = factory.Services.CreateScope();
        await action(scope.ServiceProvider.GetRequiredService<ConfirmationService>());
    }

    [Fact]
    public async Task Confirming_while_another_request_already_confirmed_is_not_an_error()
    {
        var (user, client) = await NewCitizenAsync();
        var target = (await MapAsync(client)).First(r => r.Status == ReportStatus.Verified && !r.IsMine);
        var viewer = new Viewer(user.Id, IsModerator: false);

        // Ambele cereri văd raportul fără confirmarea mea; cealaltă salvează prima, deci a mea lovește cheia primară.
        var service = ServiceRacingWith(
            () => OtherRequestAsync(s => s.ConfirmAsync(target.Id, viewer, CancellationToken.None)), out var db);
        await using (db)
        {
            var state = await service.ConfirmAsync(target.Id, viewer, CancellationToken.None);
            Assert.Equal(new ConfirmationStateDto(target.Confirmations + 1, true), state);
        }
    }

    [Fact]
    public async Task Unconfirming_while_another_request_already_did_it_is_not_an_error()
    {
        var (user, client) = await NewCitizenAsync();
        var target = (await MapAsync(client)).First(r => r.Status == ReportStatus.Verified && !r.IsMine);
        await StateAsync(await client.PostAsync($"/api/reports/{target.Id}/confirm", null));
        var viewer = new Viewer(user.Id, IsModerator: false);

        var service = ServiceRacingWith(
            () => OtherRequestAsync(s => s.UnconfirmAsync(target.Id, viewer, CancellationToken.None)), out var db);
        await using (db)
        {
            var state = await service.UnconfirmAsync(target.Id, viewer, CancellationToken.None);
            Assert.Equal(new ConfirmationStateDto(target.Confirmations, false), state);
        }
    }

    private static MultipartFormDataContent ReportForm()
    {
        var photo = new ByteArrayContent(PhotoRulesTests.Jpeg);
        photo.Headers.ContentType = new("image/jpeg");
        return new MultipartFormDataContent
        {
            { photo, "photo", "groapa.jpg" },
            { new StringContent("44.3191"), "lat" },
            { new StringContent("23.7965"), "lng" },
        };
    }
}
