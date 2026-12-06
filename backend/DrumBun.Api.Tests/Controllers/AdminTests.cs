using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using DrumBun.Api.Tests.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DrumBun.Api.Tests.Controllers;

/// <summary>
/// Panoul de administrare: accesul (doar rolul Admin), lista cu roluri și activitate, rolul Moderator
/// (care contează imediat, fără relogare) și blocarea (sesiunea deschisă se închide, logarea e refuzată).
/// Rolurile și blocarea se schimbă doar pe conturi create de test.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class AdminTests(DrumBunFactory factory) : IAsyncLifetime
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

    private Task<HttpClient> AdminAsync() =>
        TestAccounts.LoggedInClientAsync(factory, TestAccounts.Admin.Email, TestAccounts.Admin.Password);

    private async Task<(AppUser User, HttpClient Client)> NewCitizenAsync()
    {
        var user = await TestAccounts.CreateAsync(factory);
        _emails.Add(user.Email!);
        return (user, await TestAccounts.LoggedInClientAsync(factory, user.Email!, TestAccounts.Password));
    }

    private static async Task<List<AdminUserDto>> ListAsync(HttpClient admin)
    {
        var response = await admin.GetAsync("/api/admin/users");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<List<AdminUserDto>>(TestJson.Options))!;
    }

    private static async Task<AdminUserDto> UserAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AdminUserDto>(TestJson.Options))!;
    }

    private static async Task AssertErrorAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty(code, out _), $"lipsește codul {code}");
    }

    private static async Task<UserDto> MeAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<UserDto>(TestJson.Options))!;
    }

    // ---- accesul ----

    [Fact]
    public async Task Requires_login()
    {
        var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/api/admin/users/x/moderator", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/api/admin/users/x/lock", null)).StatusCode);
    }

    [Fact]
    public async Task Citizen_and_moderator_get_403_NotAdmin()
    {
        var (citizen, citizenClient) = await NewCitizenAsync();
        var moderator = await TestAccounts.LoggedInClientAsync(factory, TestAccounts.Moderator.Email, TestAccounts.Moderator.Password);

        foreach (var client in new[] { citizenClient, moderator })
        {
            await AssertErrorAsync(await client.GetAsync("/api/admin/users"), HttpStatusCode.Forbidden, "NotAdmin");
            await AssertErrorAsync(await client.PostAsync($"/api/admin/users/{citizen.Id}/moderator", null),
                HttpStatusCode.Forbidden, "NotAdmin");
            await AssertErrorAsync(await client.PostAsync($"/api/admin/users/{citizen.Id}/lock", null),
                HttpStatusCode.Forbidden, "NotAdmin");
        }

        // Celelalte rute cu rol păstrează codul lor.
        await AssertErrorAsync(await citizenClient.GetAsync("/api/moderation/reports"), HttpStatusCode.Forbidden, "NotModerator");
    }

    [Fact]
    public async Task Me_says_who_is_admin()
    {
        Assert.True((await MeAsync(await AdminAsync())).IsAdmin);
        var demo = await TestAccounts.LoggedInClientAsync(factory, TestAccounts.Demo.Email, TestAccounts.Demo.Password);
        Assert.False((await MeAsync(demo)).IsAdmin);
        var moderator = await TestAccounts.LoggedInClientAsync(factory, TestAccounts.Moderator.Email, TestAccounts.Moderator.Password);
        var me = await MeAsync(moderator);
        Assert.True(me.IsModerator);
        Assert.False(me.IsAdmin);
    }

    // ---- lista ----

    [Fact]
    public async Task List_has_roles_and_demo_accounts_first_admins_then_moderators()
    {
        var list = await ListAsync(await AdminAsync());

        var admin = Assert.Single(list, u => u.Email == TestAccounts.Admin.Email);
        Assert.True(admin is { IsAdmin: true, IsModerator: false, IsLocked: false, HasPassword: true });
        var moderator = Assert.Single(list, u => u.Email == TestAccounts.Moderator.Email);
        Assert.True(moderator is { IsAdmin: false, IsModerator: true });
        var demo = Assert.Single(list, u => u.Email == TestAccounts.Demo.Email);
        Assert.Equal(("Ana", "Ionescu", "Craiova"), (demo.FirstName, demo.LastName, demo.City));
        Assert.True(demo is { IsAdmin: false, IsModerator: false });
        // Cetățenii demo care confirmă gropi nu au parolă (nu se pot loga).
        Assert.False(Assert.Single(list, u => u.Email == "cetatean01@gropi.ro").HasPassword);

        // Ordinea: administratorii, apoi moderatorii, apoi restul.
        var ranks = list.Select(u => u.IsAdmin ? 0 : u.IsModerator ? 1 : 2).ToList();
        Assert.Equal(ranks.Order(), ranks);
    }

    [Fact]
    public async Task List_counts_reports_and_confirmations()
    {
        var (author, authorClient) = await NewCitizenAsync();
        var (confirmer, confirmerClient) = await NewCitizenAsync();
        factory.Detector.Score = 0.9; // verificat → se poate confirma
        var photo = new ByteArrayContent(PhotoRulesTests.Jpeg);
        photo.Headers.ContentType = new("image/jpeg");
        var created = await authorClient.PostAsync("/api/reports", new MultipartFormDataContent
        {
            { photo, "photo", "groapa.jpg" },
            { new StringContent("44.3191"), "lat" },
            { new StringContent("23.7965"), "lng" },
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var report = (await created.Content.ReadFromJsonAsync<ReportDto>(TestJson.Options))!;
        Assert.Equal(HttpStatusCode.OK, (await confirmerClient.PostAsync($"/api/reports/{report.Id}/confirm", null)).StatusCode);

        var list = await ListAsync(await AdminAsync());

        var a = Assert.Single(list, u => u.Id == author.Id);
        Assert.Equal((1, 0), (a.Reports, a.Confirmations));
        var c = Assert.Single(list, u => u.Id == confirmer.Id);
        Assert.Equal((0, 1), (c.Reports, c.Confirmations));
    }

    // ---- rolul Moderator ----

    [Fact]
    public async Task Moderator_role_applies_immediately_to_the_open_session()
    {
        var (citizen, client) = await NewCitizenAsync();
        var admin = await AdminAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/moderation/reports")).StatusCode);

        var granted = await UserAsync(await admin.PostAsync($"/api/admin/users/{citizen.Id}/moderator", null));
        Assert.True(granted.IsModerator);
        // Aceeași sesiune (același cookie), fără relogare: are acum acces la moderare.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/moderation/reports")).StatusCode);
        Assert.True((await MeAsync(client)).IsModerator);

        // Idempotent: a doua oară, același rezultat.
        Assert.True((await UserAsync(await admin.PostAsync($"/api/admin/users/{citizen.Id}/moderator", null))).IsModerator);

        var revoked = await UserAsync(await admin.DeleteAsync($"/api/admin/users/{citizen.Id}/moderator"));
        Assert.False(revoked.IsModerator);
        await AssertErrorAsync(await client.GetAsync("/api/moderation/reports"), HttpStatusCode.Forbidden, "NotModerator");
        Assert.False((await UserAsync(await admin.DeleteAsync($"/api/admin/users/{citizen.Id}/moderator"))).IsModerator);
    }

    // ---- blocarea ----

    [Fact]
    public async Task Lock_closes_the_open_session_and_refuses_login_until_unlocked()
    {
        var (citizen, client) = await NewCitizenAsync();
        var admin = await AdminAsync();
        await MeAsync(client);

        var locked = await UserAsync(await admin.PostAsync($"/api/admin/users/{citizen.Id}/lock", null));
        Assert.True(locked.IsLocked);

        // Sesiunea deschisă nu mai e valabilă.
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/reports/mine")).StatusCode);

        // Cu parola corectă: 403 AccountLocked; cu parola greșită: tot 401 (blocarea nu se dezvăluie).
        var fresh = factory.CreateClient();
        await AssertErrorAsync(await fresh.PostAsJsonAsync("/api/auth/login", new { email = citizen.Email, password = TestAccounts.Password }),
            HttpStatusCode.Forbidden, "AccountLocked");
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await fresh.PostAsJsonAsync("/api/auth/login", new { email = citizen.Email, password = "Gresita123!" })).StatusCode);
        Assert.True(Assert.Single(await ListAsync(admin), u => u.Id == citizen.Id).IsLocked);

        var unlocked = await UserAsync(await admin.DeleteAsync($"/api/admin/users/{citizen.Id}/lock"));
        Assert.False(unlocked.IsLocked);
        var again = await TestAccounts.LoggedInClientAsync(factory, citizen.Email!, TestAccounts.Password);
        Assert.Equal(citizen.Id, (await MeAsync(again)).Id);
    }

    [Fact]
    public async Task Lock_keeps_the_reports_of_the_account()
    {
        var (citizen, client) = await NewCitizenAsync();
        var photo = new ByteArrayContent(PhotoRulesTests.Jpeg);
        photo.Headers.ContentType = new("image/jpeg");
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsync("/api/reports", new MultipartFormDataContent
        {
            { photo, "photo", "groapa.jpg" },
            { new StringContent("44.3191"), "lat" },
            { new StringContent("23.7965"), "lng" },
        })).StatusCode);

        var locked = await UserAsync(await (await AdminAsync()).PostAsync($"/api/admin/users/{citizen.Id}/lock", null));
        Assert.Equal(1, locked.Reports);
    }

    [Fact]
    public async Task Admin_accounts_cannot_be_locked()
    {
        var admin = await AdminAsync();
        var self = Assert.Single(await ListAsync(admin), u => u.Email == TestAccounts.Admin.Email);

        await AssertErrorAsync(await admin.PostAsync($"/api/admin/users/{self.Id}/lock", null), HttpStatusCode.Conflict,
            "ProtectedAccount");
        // Rămâne logat și neblocat.
        Assert.True((await MeAsync(admin)).IsAdmin);
        Assert.False(Assert.Single(await ListAsync(admin), u => u.Id == self.Id).IsLocked);
    }

    [Fact]
    public async Task Unknown_account_gives_404()
    {
        var admin = await AdminAsync();
        var id = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PostAsync($"/api/admin/users/{id}/moderator", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.DeleteAsync($"/api/admin/users/{id}/moderator")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PostAsync($"/api/admin/users/{id}/lock", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.DeleteAsync($"/api/admin/users/{id}/lock")).StatusCode);
    }
}
