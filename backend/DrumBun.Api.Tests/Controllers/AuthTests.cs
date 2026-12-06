using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DrumBun.Api.Contracts;
using DrumBun.Api.Infrastructure.Security;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace DrumBun.Api.Tests.Controllers;

/// <summary>
/// /api/auth: același comportament ca mock-ul din frontend (mock.test.ts, „autentificare”) și
/// aceleași coduri de eroare ca ASP.NET Core Identity.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class AuthTests(DrumBunFactory factory) : IAsyncLifetime
{
    private readonly List<string> _createdEmails = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var email in _createdEmails) await TestAccounts.DeleteAsync(factory, email);
    }

    private string NewEmail()
    {
        var email = TestAccounts.NewEmail();
        _createdEmails.Add(email);
        return email;
    }

    private static object RegisterBody(string email, string password = TestAccounts.Password) =>
        new { email, password, firstName = "Ion", lastName = "Pop", city = "Craiova" };

    /// <summary>Codurile de eroare din ValidationProblem ({ "errors": { "Cod": [...] } }).</summary>
    private static async Task<string[]> ErrorCodesAsync(HttpResponseMessage response)
    {
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        return problem!.Errors.Keys.Order().ToArray();
    }

    // ---- sesiunea ----

    [Fact]
    public async Task Me_WithoutLogin_Returns401_NotARedirect()
    {
        var response = await factory.CreateClient().GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Login_WrongPassword_Returns401()
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = TestAccounts.Demo.Email, password = "gresita" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Login_UnknownEmail_Returns401()
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = "nu-exista@example.com", password = TestAccounts.Password });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Login_Demo_ReturnsTheUser_WithExactlyTheContractFields_AndStartsASession()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/auth/login",
            new { email = TestAccounts.Demo.Email, password = TestAccounts.Demo.Password });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        // Exact câmpurile din types.ts (User), fără parolă sau alte date interne.
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(
            ["city", "email", "firstName", "hasPassword", "id", "isAdmin", "isModerator", "lastName"],
            json.RootElement.EnumerateObject().Select(p => p.Name).Order());
        var user = json.RootElement.Deserialize<UserDto>(JsonSerializerOptions.Web)!;
        Assert.Equal(new UserDto(user.Id, "demo@gropi.ro", "Ana", "Ionescu", "Craiova", HasPassword: true, IsModerator: false, IsAdmin: false), user);

        var me = await client.GetFromJsonAsync<UserDto>("/api/auth/me");
        Assert.Equal(user, me);
    }

    [Fact]
    public async Task Login_IgnoresCaseAndSpacesInEmail()
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = "  DEMO@gropi.ro ", password = TestAccounts.Demo.Password });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Login_Moderator_IsModerator()
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = TestAccounts.Moderator.Email, password = TestAccounts.Moderator.Password });

        var user = await response.Content.ReadFromJsonAsync<UserDto>();
        Assert.True(user!.IsModerator);
    }

    [Fact]
    public async Task SessionCookie_IsHttpOnly_AndSameSiteLax()
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = TestAccounts.Demo.Email, password = TestAccounts.Demo.Password });

        var cookie = response.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("DrumBun.Auth="));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Logout_Returns204_AndEndsTheSession()
    {
        var client = await TestAccounts.LoggedInClientAsync(factory, TestAccounts.Demo.Email, TestAccounts.Demo.Password);

        var response = await client.PostAsync("/api/auth/logout", null);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task A_deleted_account_loses_its_open_session_immediately()
    {
        // Contul e verificat în bază la fiecare cerere (IdentitySetup), nu doar la 30 de minute.
        var email = NewEmail();
        var user = await TestAccounts.CreateAsync(factory, email);
        var client = await TestAccounts.LoggedInClientAsync(factory, email, TestAccounts.Password);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);

        await TestAccounts.DeleteAsync(factory, user.Email!);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/reports/mine")).StatusCode);
    }

    // ---- cont nou ----

    [Fact]
    public async Task Register_CreatesTheAccount_AndLogsIn()
    {
        var client = factory.CreateClient();
        var email = NewEmail();

        var response = await client.PostAsJsonAsync("/api/auth/register", RegisterBody(email));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var user = await response.Content.ReadFromJsonAsync<UserDto>();
        Assert.Equal(new UserDto(user!.Id, email, "Ion", "Pop", "Craiova", HasPassword: true, IsModerator: false, IsAdmin: false), user);
        Assert.Equal(user, await client.GetFromJsonAsync<UserDto>("/api/auth/me"));
    }

    [Fact]
    public async Task Register_ExistingEmail_Returns400_DuplicateEmail_Only()
    {
        var email = NewEmail();
        await factory.CreateClient().PostAsJsonAsync("/api/auth/register", RegisterBody(email));

        var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/register", RegisterBody(email.ToUpperInvariant()));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(["DuplicateEmail"], await ErrorCodesAsync(response));
    }

    [Fact]
    public async Task Register_WeakPassword_Returns400_WithEveryBrokenRule()
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/register", RegisterBody(NewEmail(), "abc"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(
            ["PasswordRequiresDigit", "PasswordRequiresNonAlphanumeric", "PasswordRequiresUpper", "PasswordTooShort"],
            await ErrorCodesAsync(response));
    }

    [Fact]
    public async Task Register_InvalidEmail_Returns400_InvalidEmail()
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/auth/register", RegisterBody("nu-e-email"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(["InvalidEmail"], await ErrorCodesAsync(response));
    }

    // ---- profil și parolă ----

    [Fact]
    public async Task UpdateProfile_SavesTrimmedValues()
    {
        var email = NewEmail();
        var client = factory.CreateClient();
        await client.PostAsJsonAsync("/api/auth/register", RegisterBody(email));

        var response = await client.PutAsJsonAsync("/api/auth/me",
            new { firstName = " Maria ", lastName = "Popa", city = "Băilești" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var user = await client.GetFromJsonAsync<UserDto>("/api/auth/me");
        Assert.Equal(("Maria", "Popa", "Băilești"), (user!.FirstName, user.LastName, user.City));
    }

    [Fact]
    public async Task UpdateProfile_WithoutLogin_Returns401()
    {
        var response = await factory.CreateClient().PutAsJsonAsync("/api/auth/me",
            new { firstName = "A", lastName = "B", city = "C" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task ChangePassword_WrongCurrentPassword_Returns400_PasswordMismatch()
    {
        var email = NewEmail();
        var client = factory.CreateClient();
        await client.PostAsJsonAsync("/api/auth/register", RegisterBody(email));

        var response = await client.PostAsJsonAsync("/api/auth/password",
            new { currentPassword = "Gresita123!", newPassword = "ParolaNoua1!" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(["PasswordMismatch"], await ErrorCodesAsync(response));
    }

    [Fact]
    public async Task ChangePassword_ReportsMismatchAndWeakNewPassword_Together()
    {
        var email = NewEmail();
        var client = factory.CreateClient();
        await client.PostAsJsonAsync("/api/auth/register", RegisterBody(email));

        var response = await client.PostAsJsonAsync("/api/auth/password",
            new { currentPassword = "Gresita123!", newPassword = "scurta" });

        Assert.Equal(
            ["PasswordMismatch", "PasswordRequiresDigit", "PasswordRequiresNonAlphanumeric", "PasswordRequiresUpper", "PasswordTooShort"],
            await ErrorCodesAsync(response));
    }

    [Fact]
    public async Task ChangePassword_Returns204_KeepsTheSession_AndOnlyTheNewPasswordWorks()
    {
        var email = NewEmail();
        var client = factory.CreateClient();
        await client.PostAsJsonAsync("/api/auth/register", RegisterBody(email));

        var response = await client.PostAsJsonAsync("/api/auth/password",
            new { currentPassword = TestAccounts.Password, newPassword = "ParolaNoua1!" });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
        var oldLogin = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email, password = TestAccounts.Password });
        var newLogin = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email, password = "ParolaNoua1!" });
        Assert.Equal(HttpStatusCode.Unauthorized, oldLogin.StatusCode);
        Assert.Equal(HttpStatusCode.OK, newLogin.StatusCode);
    }

    // ---- durata sesiunii (4 ore fixe de la logare) ----

    /// <summary>
    /// O instanță separată a API-ului, în care cookie-ul și verificarea sesiunii citesc ora de la un ceas fals,
    /// deci putem „da ceasul înainte” cu 4 ore fără să așteptăm.
    /// </summary>
    private (WebApplicationFactory<Program> App, FakeTimeProvider Time) AppWithFakeClock()
    {
        var time = new FakeTimeProvider(DateTimeOffset.UtcNow);
        var app = factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.PostConfigure<CookieAuthenticationOptions>(IdentityConstants.ApplicationScheme, o => o.TimeProvider = time);
            services.PostConfigure<SecurityStampValidatorOptions>(o => o.TimeProvider = time);
        }));
        return (app, time);
    }

    private async Task<HttpClient> RegisteredClientAsync(WebApplicationFactory<Program> app, string email)
    {
        var client = app.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/auth/register", RegisterBody(email))).StatusCode);
        return client;
    }

    [Fact]
    public async Task The_session_lasts_4_hours_from_login_even_if_used()
    {
        Assert.Equal(TimeSpan.FromHours(4), IdentitySetup.SessionLifetime);
        var (app, time) = AppWithFakeClock();
        using var _ = app;
        var client = await RegisteredClientAsync(app, NewEmail());

        // Folosită des, aproape 4 ore: rămâne valabilă, dar nu se prelungește.
        for (var i = 0; i < 4; i++)
        {
            time.Advance(TimeSpan.FromMinutes(59));
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
        }

        time.Advance(TimeSpan.FromMinutes(5)); // 4 h 1 min de la logare
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/reports/mine")).StatusCode);
    }

    [Fact]
    public async Task Changing_the_password_does_not_extend_the_session()
    {
        var (app, time) = AppWithFakeClock();
        using var _ = app;
        var client = await RegisteredClientAsync(app, NewEmail());

        time.Advance(TimeSpan.FromHours(3));
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/api/auth/password",
            new { currentPassword = TestAccounts.Password, newPassword = "ParolaNoua1!" })).StatusCode);

        time.Advance(TimeSpan.FromHours(1) + TimeSpan.FromMinutes(1));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task The_session_cookie_expires_in_4_hours()
    {
        var client = factory.CreateClient();
        var before = DateTimeOffset.UtcNow;

        var response = await client.PostAsJsonAsync("/api/auth/login",
            new { email = TestAccounts.Demo.Email, password = TestAccounts.Demo.Password });

        // Și browserul șterge cookie-ul după 4 ore (atributul expires).
        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"), c => c.StartsWith(IdentitySetup.CookieName + "="));
        var expires = DateTimeOffset.Parse(cookie.Split(';').Select(p => p.Trim())
            .Single(p => p.StartsWith("expires=", StringComparison.OrdinalIgnoreCase))["expires=".Length..]);
        Assert.InRange(expires - before, TimeSpan.FromHours(4) - TimeSpan.FromMinutes(1), TimeSpan.FromHours(4) + TimeSpan.FromMinutes(1));
    }

    // ---- limitarea încercărilor ----

    [Fact]
    public async Task Login_TooManyAttempts_Returns429()
    {
        // O instanță separată a API-ului, cu o limită mică (3 încercări pe minut).
        using var limited = factory.WithWebHostBuilder(builder => builder.ConfigureAppConfiguration(config =>
            config.AddInMemoryCollection(new Dictionary<string, string?> { ["LoginRateLimit:PermitLimit"] = "3" })));
        var client = limited.CreateClient();
        var wrong = new { email = TestAccounts.Demo.Email, password = "gresita" };

        for (var i = 0; i < 3; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/api/auth/login", wrong)).StatusCode);

        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.PostAsJsonAsync("/api/auth/login", wrong)).StatusCode);
    }
}
