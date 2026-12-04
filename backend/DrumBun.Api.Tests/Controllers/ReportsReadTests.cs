using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DrumBun.Api.Tests.Controllers;

/// <summary>
/// Citirea rapoartelor: harta (GeoJSON), detaliul, „Rapoartele mele”, gropile apropiate, cu regulile de
/// vizibilitate din mock (mock.test.ts) și cele 30 de gropi demo (aceleași ca în frontend).
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class ReportsReadTests(DrumBunFactory factory) : IAsyncLifetime
{
    private const string CraiovaLarge = "23.5,44.1,24.1,44.5"; // același bbox ca în mock.test.ts
    private const int DemoTotal = 30;

    private readonly List<string> _emails = [];
    private readonly List<Guid> _reports = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Reports.Where(r => _reports.Contains(r.Id)).ExecuteDeleteAsync();
        }
        foreach (var email in _emails) await TestAccounts.DeleteAsync(factory, email);
    }

    private Task<HttpClient> DemoAsync() =>
        TestAccounts.LoggedInClientAsync(factory, TestAccounts.Demo.Email, TestAccounts.Demo.Password);

    private Task<HttpClient> ModeratorAsync() =>
        TestAccounts.LoggedInClientAsync(factory, TestAccounts.Moderator.Email, TestAccounts.Moderator.Password);

    private async Task<(AppUser User, HttpClient Client)> NewCitizenAsync()
    {
        var user = await TestAccounts.CreateAsync(factory);
        _emails.Add(user.Email!);
        return (user, await TestAccounts.LoggedInClientAsync(factory, user.Email!, TestAccounts.Password));
    }

    private static async Task<List<ReportDto>> MapReportsAsync(HttpClient client, string bbox = CraiovaLarge)
    {
        using var json = JsonDocument.Parse(await client.GetStringAsync($"/api/reports?bbox={bbox}"));
        return json.RootElement.GetProperty("features").EnumerateArray().Select(f =>
        {
            var coordinates = f.GetProperty("geometry").GetProperty("coordinates");
            var properties = f.GetProperty("properties").Deserialize<ReportPropertiesDto>(TestJson.Options)!;
            return new ReportDto
            {
                Id = properties.Id, Address = properties.Address, Description = properties.Description,
                PhotoUrl = properties.PhotoUrl, Status = properties.Status, Confidence = properties.Confidence,
                CreatedAt = properties.CreatedAt, StatusHistory = properties.StatusHistory,
                Confirmations = properties.Confirmations, ConfirmedByMe = properties.ConfirmedByMe, IsMine = properties.IsMine,
                Lng = coordinates[0].GetDouble(), Lat = coordinates[1].GetDouble(),
            };
        }).ToList();
    }

    private static async Task<List<ReportDto>> GetListAsync(HttpClient client, string url) =>
        (await client.GetFromJsonAsync<List<ReportDto>>(url, TestJson.Options))!;

    private static async Task<string[]> ErrorCodesAsync(HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("errors").EnumerateObject().Select(p => p.Name).ToArray();
    }

    // ---- harta ----

    [Theory]
    [InlineData($"/api/reports?bbox={CraiovaLarge}")]
    [InlineData("/api/reports/mine")]
    [InlineData("/api/reports/nearby?lat=44.3&lng=23.8")]
    [InlineData("/api/reports/00000000-0000-0000-0000-000000000001")]
    public async Task EverythingRequiresLogin_401(string url) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync(url)).StatusCode);

    [Fact]
    public async Task Map_IsGeoJson_WithLngLatOrder_AndPropertiesWithoutCoordinates()
    {
        var client = await DemoAsync();

        using var json = JsonDocument.Parse(await client.GetStringAsync($"/api/reports?bbox={CraiovaLarge}"));
        var root = json.RootElement;

        Assert.Equal("FeatureCollection", root.GetProperty("type").GetString());
        var features = root.GetProperty("features").EnumerateArray().ToList();
        Assert.NotEmpty(features);
        Assert.All(features, f =>
        {
            Assert.Equal("Feature", f.GetProperty("type").GetString());
            var geometry = f.GetProperty("geometry");
            Assert.Equal("Point", geometry.GetProperty("type").GetString());
            // Craiova: longitudinea ~23,8, latitudinea ~44,3 → ordinea GeoJSON e [lng, lat].
            Assert.InRange(geometry.GetProperty("coordinates")[0].GetDouble(), 23.5, 24.1);
            Assert.InRange(geometry.GetProperty("coordinates")[1].GetDouble(), 44.1, 44.5);
            // properties = Report fără lat/lng (ReportProperties din types.ts), exact aceste câmpuri.
            Assert.Equal(
                ["address", "confidence", "confirmations", "confirmedByMe", "createdAt", "description", "id",
                 "isMine", "photoUrl", "status", "statusHistory"],
                f.GetProperty("properties").EnumerateObject().Select(p => p.Name).Order());
        });
    }

    [Fact]
    public async Task Map_HasTheDemoReports_ButNotTheRejectedOnes()
    {
        var client = await DemoAsync();

        var reports = await MapReportsAsync(client);

        var demo = reports.Where(r => r.PhotoUrl.StartsWith("/mock/")).ToList();
        var expectedVisible = DemoReports.Generate(DateTime.UtcNow).Count(s => s.Status != ReportStatus.Rejected);
        Assert.Equal(expectedVisible, demo.Count);
        Assert.DoesNotContain(reports, r => r.Status == ReportStatus.Rejected);
    }

    [Fact]
    public async Task Map_ConfirmationCounts_AreTheOnesFromTheMock()
    {
        var client = await DemoAsync();
        // În mock: confirmabile → (i × 7) mod 23, celelalte → (i × 3) mod 6.
        var expected = DemoReports.Generate(DateTime.UtcNow)
            .Where(s => s.Status != ReportStatus.Rejected)
            .Select(s => ReportStatusRules.Confirmable.Contains(s.Status) ? s.Index * 7 % 23 : s.Index * 3 % 6)
            .Order();

        var reports = (await MapReportsAsync(client)).Where(r => r.PhotoUrl.StartsWith("/mock/")).ToList();

        Assert.Equal(expected, reports.Select(r => r.Confirmations).Order());
        Assert.Contains(reports, r => r.Confirmations >= 10); // insigna de pe hartă
        Assert.All(reports, r => Assert.False(r.ConfirmedByMe));
    }

    [Theory]
    [InlineData("")]
    [InlineData("abc")]
    [InlineData("23.5,44.1,24.1")]
    [InlineData("24.1,44.1,23.5,44.5")] // min > max
    [InlineData("23.5,44.1,24.1,NaN")]
    public async Task Map_InvalidBBox_Returns400_InvalidBBox(string bbox)
    {
        var client = await DemoAsync();

        var response = await client.GetAsync($"/api/reports?bbox={bbox}");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(["InvalidBBox"], await ErrorCodesAsync(response));
    }

    [Fact]
    public async Task Map_ZoomedOutBeyond180Degrees_StillWorks()
    {
        var client = await DemoAsync();

        var reports = await MapReportsAsync(client, "-540,-90,540,90");

        Assert.Equal(DemoTotal - DemoReports.Generate(DateTime.UtcNow).Count(s => s.Status == ReportStatus.Rejected),
            reports.Count(r => r.PhotoUrl.StartsWith("/mock/")));
    }

    [Fact]
    public async Task Map_OtherCity_HasNoCraiovaReports()
    {
        var client = await DemoAsync();

        var reports = await MapReportsAsync(client, "26.0,44.4,26.2,44.5"); // București

        Assert.DoesNotContain(reports, r => r.PhotoUrl.StartsWith("/mock/"));
    }

    // ---- „Rapoartele mele” ----

    [Fact]
    public async Task Mine_Demo_HasTheSameReportsAsInTheMock_NewestFirst_IncludingTheRejectedOne()
    {
        var client = await DemoAsync();
        // Ca în mock: primele 4 gropi și prima respinsă (care poate fi chiar printre primele 4).
        var specs = DemoReports.Generate(DateTime.UtcNow);
        var firstRejected = specs.First(s => s.Status == ReportStatus.Rejected).Index;
        var expectedCount = specs.Count(s => s.Index < 4 || s.Index == firstRejected);

        var mine = await GetListAsync(client, "/api/reports/mine");

        Assert.Equal(expectedCount, mine.Count);
        Assert.All(mine, r => Assert.True(r.IsMine));
        Assert.Single(mine, r => r.Status == ReportStatus.Rejected);
        Assert.Equal(mine.OrderByDescending(r => r.CreatedAt).Select(r => r.Id), mine.Select(r => r.Id));
    }

    [Fact]
    public async Task Mine_NewAccount_IsEmpty()
    {
        var (_, client) = await NewCitizenAsync();

        Assert.Empty(await GetListAsync(client, "/api/reports/mine"));
    }

    // ---- detaliul ----

    [Fact]
    public async Task ById_RejectedReport_VisibleToAuthorAndModerators_404ForOthers()
    {
        var demo = await DemoAsync();
        var rejected = (await GetListAsync(demo, "/api/reports/mine")).Single(r => r.Status == ReportStatus.Rejected);
        var url = $"/api/reports/{rejected.Id}";

        var forAuthor = await demo.GetFromJsonAsync<ReportDto>(url, TestJson.Options);
        Assert.Equal(ReportStatus.Rejected, forAuthor!.Status);
        Assert.True(forAuthor.IsMine);

        var forModerator = await (await ModeratorAsync()).GetFromJsonAsync<ReportDto>(url, TestJson.Options);
        Assert.False(forModerator!.IsMine);

        var (_, other) = await NewCitizenAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task ById_ReturnsTheSameReportAsTheMap_WithLatLng()
    {
        var client = await DemoAsync();
        var fromMap = (await MapReportsAsync(client)).First(r => r.PhotoUrl.StartsWith("/mock/"));

        var report = await client.GetFromJsonAsync<ReportDto>($"/api/reports/{fromMap.Id}", TestJson.Options);

        Assert.Equal(fromMap.Lat, report!.Lat);
        Assert.Equal(fromMap.Lng, report.Lng);
        Assert.Equal(fromMap.Status, report.Status);
        Assert.Equal(fromMap.Confirmations, report.Confirmations);
    }

    [Theory]
    [InlineData("/api/reports/00000000-0000-0000-0000-000000000001")]
    [InlineData("/api/reports/nu-e-un-id")]
    public async Task ById_Unknown_Returns404(string url)
    {
        var client = await DemoAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task Dates_AreIsoUtcWithMilliseconds_LikeJavaScript()
    {
        var client = await DemoAsync();

        using var json = JsonDocument.Parse(await client.GetStringAsync("/api/reports/mine"));

        foreach (var report in json.RootElement.EnumerateArray())
        {
            Assert.Matches(TestJson.IsoPattern, report.GetProperty("createdAt").GetString()!);
            foreach (var h in report.GetProperty("statusHistory").EnumerateArray())
                Assert.Matches(TestJson.IsoPattern, h.GetProperty("at").GetString()!);
        }
    }

    // ---- gropile apropiate ----

    [Fact]
    public async Task Nearby_ClosestFirst_WithinTheRadius_WithoutRejected()
    {
        var client = await DemoAsync();
        var target = (await MapReportsAsync(client)).First(r => r.PhotoUrl.StartsWith("/mock/"));

        var nearby = await GetListAsync(client, FormattableString.Invariant($"/api/reports/nearby?lat={target.Lat:R}&lng={target.Lng:R}&radius=30"));

        Assert.Equal(target.Id, nearby[0].Id); // chiar groapa din punctul cerut (distanța 0)
        Assert.DoesNotContain(nearby, r => r.Status == ReportStatus.Rejected);
    }

    [Fact]
    public async Task Nearby_DoesNotReturnARejectedReport_EvenAtItsExactPosition()
    {
        var demo = await DemoAsync();
        var rejected = (await GetListAsync(demo, "/api/reports/mine")).Single(r => r.Status == ReportStatus.Rejected);

        var nearby = await GetListAsync(demo, FormattableString.Invariant($"/api/reports/nearby?lat={rejected.Lat:R}&lng={rejected.Lng:R}&radius=1"));

        Assert.DoesNotContain(nearby, r => r.Id == rejected.Id);
    }

    [Fact]
    public async Task Nearby_FarFromEverything_IsEmpty()
    {
        var client = await DemoAsync();

        Assert.Empty(await GetListAsync(client, "/api/reports/nearby?lat=45.75&lng=21.23&radius=200")); // Timișoara
    }

    [Theory]
    [InlineData("/api/reports/nearby?lng=23.8")]
    [InlineData("/api/reports/nearby?lat=44.3")]
    [InlineData("/api/reports/nearby?lat=95&lng=23.8")]
    public async Task Nearby_InvalidCoordinates_Returns400(string url)
    {
        var client = await DemoAsync();

        var response = await client.GetAsync(url);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(["InvalidCoordinates"], await ErrorCodesAsync(response));
    }

    // ---- nota moderatorului (decis 2026-12-02) ----

    [Fact]
    public async Task ModeratorNote_IsVisibleToAuthorAndModerators_NullForOthers()
    {
        var (author, authorClient) = await NewCitizenAsync();
        var (_, otherClient) = await NewCitizenAsync();
        var now = DateTime.UtcNow;
        var report = Report.Create(author.Id, 44.31, 23.79, null, "/api/photos/test.jpg", 0.5,
            ReportStatus.Pending, null, now);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var moderator = await db.Users.SingleAsync(u => u.Email == DbSeeder.ModeratorEmail);
            report.ChangeStatus(ReportStatus.Verified, "Verificată pe teren.", moderator.Id, now);
            db.Reports.Add(report);
            _reports.Add(report.Id);
            await db.SaveChangesAsync();
        }
        var url = $"/api/reports/{report.Id}";

        var forAuthor = await authorClient.GetFromJsonAsync<ReportDto>(url, TestJson.Options);
        var forModerator = await (await ModeratorAsync()).GetFromJsonAsync<ReportDto>(url, TestJson.Options);
        var forOther = await otherClient.GetFromJsonAsync<ReportDto>(url, TestJson.Options);

        Assert.Equal("Verificată pe teren.", forAuthor!.StatusHistory[^1].Note);
        Assert.Equal("Verificată pe teren.", forModerator!.StatusHistory[^1].Note);
        Assert.False(forOther!.IsMine);
        Assert.All(forOther.StatusHistory, h => Assert.Null(h.Note));
    }

    [Fact]
    public async Task Response_NeverContainsTheAuthor()
    {
        var client = await DemoAsync();

        var text = await client.GetStringAsync("/api/reports/mine");

        Assert.DoesNotContain("authorId", text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("changedById", text, StringComparison.OrdinalIgnoreCase);
    }
}
