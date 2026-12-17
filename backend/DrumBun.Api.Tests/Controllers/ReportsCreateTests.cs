using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Detection;
using DrumBun.Api.Infrastructure.Geocoding;
using DrumBun.Api.Services;
using DrumBun.Api.Tests.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Tests.Controllers;

/// <summary>
/// POST /api/reports (ca createReport din mock): decizia după scor, adresa, poza salvată și servită la
/// /api/photos, validările și faptul că o cerere greșită nu lasă nimic în urmă (nici în bază, nici pe disc).
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class ReportsCreateTests(DrumBunFactory factory) : IAsyncLifetime
{
    private const string Lat = "44.3191", Lng = "23.7965";
    private const string PhotoUrlPattern = @"^/api/photos/[0-9a-f]{32}\.(jpg|png|webp)$";

    private readonly List<string> _emails = [];

    public Task InitializeAsync()
    {
        factory.Detector.Score = 0.9;
        factory.Geocoder.Result = StubGeocoder.Default;
        return Task.CompletedTask;
    }

    public async Task DisposeAsync()
    {
        factory.Detector.Problem = null; // detectorul e comun pentru toate testele

        // Rapoartele create aici aparțin conturilor noi; le ștergem, ca numărătorile din celelalte teste să rămână.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ids = await db.Users.Where(u => _emails.Contains(u.Email!)).Select(u => u.Id).ToListAsync();
            await db.Reports.Where(r => ids.Contains(r.AuthorId)).ExecuteDeleteAsync();
        }
        foreach (var email in _emails) await TestAccounts.DeleteAsync(factory, email);
    }

    private async Task<HttpClient> NewCitizenAsync()
    {
        var user = await TestAccounts.CreateAsync(factory);
        _emails.Add(user.Email!);
        return await TestAccounts.LoggedInClientAsync(factory, user.Email!, TestAccounts.Password);
    }

    /// <summary>Formularul exact ca în frontend (http.ts): photo „groapa.jpg”, lat, lng, description opțional.</summary>
    private static MultipartFormDataContent Form(byte[]? photo, string? lat = Lat, string? lng = Lng,
        string? description = null, string contentType = "image/jpeg")
    {
        var form = new MultipartFormDataContent();
        if (photo is not null)
        {
            var file = new ByteArrayContent(photo);
            file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
            form.Add(file, "photo", "groapa.jpg");
        }
        if (lat is not null) form.Add(new StringContent(lat), "lat");
        if (lng is not null) form.Add(new StringContent(lng), "lng");
        if (description is not null) form.Add(new StringContent(description), "description");
        return form;
    }

    private static async Task<ReportDto> CreatedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ReportDto>(TestJson.Options))!;
    }

    private static async Task AssertErrorAsync(HttpResponseMessage response, HttpStatusCode status, string code)
    {
        Assert.Equal(status, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty(code, out _), $"lipsește codul {code}");
    }

    private int PhotoCount() =>
        Directory.Exists(factory.PhotosFolder) ? Directory.GetFiles(factory.PhotosFolder).Length : 0;

    [Fact]
    public async Task Requires_login()
    {
        var response = await factory.CreateClient().PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg));
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task A_confident_detection_is_approved_automatically()
    {
        var client = await NewCitizenAsync();
        factory.Detector.Score = 0.9;

        var response = await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg, description: "  Groapă mare  "));
        var report = await CreatedAsync(response);

        Assert.Equal(ReportStatus.Verified, report.Status);
        Assert.Equal(0.9, report.Confidence);
        Assert.Equal(44.3191, report.Lat);
        Assert.Equal(23.7965, report.Lng);
        Assert.Equal("Groapă mare", report.Description);
        Assert.Equal(new AddressDto("Strada Olteț 7", "Centru, Craiova"), report.Address);
        Assert.Matches(PhotoUrlPattern, report.PhotoUrl);
        Assert.EndsWith(".jpg", report.PhotoUrl);
        Assert.True(report.IsMine);
        Assert.Equal(0, report.Confirmations);
        Assert.False(report.ConfirmedByMe);
        // Ca în mock: întâi „în verificare”, apoi decizia detectorului, la același moment.
        Assert.Equal([ReportStatus.Pending, ReportStatus.Verified], report.StatusHistory.Select(h => h.Status));
        Assert.All(report.StatusHistory, h => Assert.Equal(report.CreatedAt, h.At));
        Assert.Equal($"/api/reports/{report.Id}", response.Headers.Location?.AbsolutePath);

        // Același raport se citește apoi din bază (inclusiv ordinea din istoric) și apare primul în „Rapoartele mele”.
        var saved = await client.GetFromJsonAsync<ReportDto>($"/api/reports/{report.Id}", TestJson.Options);
        Assert.Equal(report.StatusHistory.Select(h => h.Status), saved!.StatusHistory.Select(h => h.Status));
        Assert.Equal(report.CreatedAt, saved.CreatedAt);
        Assert.Equal(report.Address, saved.Address);
        var mine = await client.GetFromJsonAsync<List<ReportDto>>("/api/reports/mine", TestJson.Options);
        Assert.Equal(report.Id, mine![0].Id);

        var json = await response.Content.ReadAsStringAsync();
        Assert.Matches(TestJson.IsoPattern, JsonDocument.Parse(json).RootElement.GetProperty("createdAt").GetString());
    }

    [Fact]
    public async Task An_uncertain_detection_goes_to_the_moderator_and_is_on_the_map()
    {
        var client = await NewCitizenAsync();
        factory.Detector.Score = 0.5;

        var report = await CreatedAsync(await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg)));

        Assert.Equal(ReportStatus.Pending, report.Status);
        Assert.Equal([ReportStatus.Pending], report.StatusHistory.Select(h => h.Status));
        var map = await client.GetStringAsync("/api/reports?bbox=23.79,44.31,23.80,44.33");
        Assert.Contains(report.Id.ToString(), map);
    }

    [Fact]
    public async Task A_weak_detection_is_rejected_hidden_from_the_map_but_visible_to_the_author()
    {
        var client = await NewCitizenAsync();
        factory.Detector.Score = 0.1;

        var report = await CreatedAsync(await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg)));

        Assert.Equal(ReportStatus.Rejected, report.Status);
        Assert.Equal([ReportStatus.Pending, ReportStatus.Rejected], report.StatusHistory.Select(h => h.Status));
        var map = await client.GetStringAsync("/api/reports?bbox=23.79,44.31,23.80,44.33");
        Assert.DoesNotContain(report.Id.ToString(), map);
        var mine = await client.GetFromJsonAsync<List<ReportDto>>("/api/reports/mine", TestJson.Options);
        Assert.Contains(mine!, r => r.Id == report.Id);
    }

    [Fact]
    public async Task When_the_detector_fails_the_report_goes_to_the_moderator_without_a_score_and_says_why()
    {
        var client = await NewCitizenAsync();
        factory.Detector.Problem = "Detectorul automat nu poate fi contactat (ml-service e oprit).";

        var report = await CreatedAsync(await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg)));

        Assert.Equal(ReportStatus.Pending, report.Status);
        Assert.Null(report.Confidence);
        var entry = Assert.Single(report.StatusHistory);
        Assert.Equal(
            "Detectorul automat nu poate fi contactat (ml-service e oprit). Raportul a fost trimis la moderator fără scor.",
            entry.Note);
        var map = await client.GetStringAsync("/api/reports?bbox=23.79,44.31,23.80,44.33");
        Assert.Contains(report.Id.ToString(), map);
    }

    [Fact]
    public void The_thresholds_come_from_appsettings()
    {
        var options = factory.Services.GetRequiredService<IOptions<DetectionOptions>>().Value;
        Assert.Equal((0.75, 0.20), (options.ApproveAt, options.RejectBelow));
    }

    [Fact]
    public async Task Without_an_address_the_report_is_still_created()
    {
        var client = await NewCitizenAsync();
        factory.Geocoder.Result = null;

        var report = await CreatedAsync(await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg)));

        Assert.Null(report.Address);
    }

    [Fact]
    public async Task The_photo_is_served_after_login_with_its_type()
    {
        var client = await NewCitizenAsync();
        var report = await CreatedAsync(await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg)));

        var photo = await client.GetAsync(report.PhotoUrl);
        Assert.Equal(HttpStatusCode.OK, photo.StatusCode);
        Assert.Equal("image/jpeg", photo.Content.Headers.ContentType?.MediaType);
        Assert.Equal(PhotoRulesTests.Jpeg, await photo.Content.ReadAsByteArrayAsync());
        Assert.Equal(TimeSpan.FromDays(30), photo.Headers.CacheControl?.MaxAge);
        Assert.True(photo.Headers.CacheControl?.Private);

        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync(report.PhotoUrl)).StatusCode);
    }

    [Theory]
    [InlineData("png")]
    [InlineData("webp")]
    public async Task Png_and_webp_are_accepted_too(string extension)
    {
        var client = await NewCitizenAsync();
        var (content, type) = extension == "png" ? (PhotoRulesTests.Png, "image/png") : (PhotoRulesTests.WebP, "image/webp");

        var report = await CreatedAsync(await client.PostAsync("/api/reports", Form(content, contentType: type)));

        Assert.EndsWith("." + extension, report.PhotoUrl);
        var photo = await client.GetAsync(report.PhotoUrl);
        Assert.Equal(type, photo.Content.Headers.ContentType?.MediaType);
    }

    [Theory]
    [InlineData("00000000000000000000000000000000.jpg")] // nume valid, dar nu există
    [InlineData("appsettings.json")]
    [InlineData("..%2F..%2Fappsettings.json")]
    [InlineData("..%5C..%5Cappsettings.json")]
    public async Task Unknown_or_foreign_file_names_give_404(string name)
    {
        var client = await NewCitizenAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/photos/{name}")).StatusCode);
    }

    public static TheoryData<byte[]?, HttpStatusCode, string> BadPhotos => new()
    {
        { null, HttpStatusCode.BadRequest, "PhotoRequired" },
        { Array.Empty<byte>(), HttpStatusCode.BadRequest, "PhotoRequired" },
        { PhotoRulesTests.Jpeg.Concat(new byte[PhotoRules.MaxBytes]).ToArray(), HttpStatusCode.RequestEntityTooLarge, "PhotoTooLarge" },
        // Text trimis cu numele „groapa.jpg” și tipul image/jpeg: contează conținutul, nu ce declară clientul.
        { "nu e o poza"u8.ToArray(), HttpStatusCode.UnsupportedMediaType, "UnsupportedPhotoType" },
    };

    [Theory]
    [MemberData(nameof(BadPhotos), DisableDiscoveryEnumeration = true)] // poza de 5 MB nu se copiază la descoperirea testelor
    public async Task Bad_photos_are_refused_before_any_work(byte[]? photo, HttpStatusCode status, string code)
    {
        var client = await NewCitizenAsync();
        var (detectorCalls, geocoderCalls, photos) = (factory.Detector.Calls, factory.Geocoder.Calls, PhotoCount());

        await AssertErrorAsync(await client.PostAsync("/api/reports", Form(photo)), status, code);

        Assert.Equal((detectorCalls, geocoderCalls, photos), (factory.Detector.Calls, factory.Geocoder.Calls, PhotoCount()));
    }

    [Fact]
    public async Task A_photo_of_exactly_5_MB_is_accepted()
    {
        var client = await NewCitizenAsync();
        byte[] photo = [.. PhotoRulesTests.Jpeg, .. new byte[PhotoRules.MaxBytes - PhotoRulesTests.Jpeg.Length]];

        await CreatedAsync(await client.PostAsync("/api/reports", Form(photo)));
    }

    [Theory]
    [InlineData(null, Lng)]
    [InlineData(Lat, null)]
    [InlineData("abc", Lng)]
    [InlineData("44,3191", Lng)] // virgula zecimală nu e acceptată (frontend-ul trimite String(lat), cu punct)
    [InlineData("91", Lng)]
    [InlineData(Lat, "-181")]
    public async Task Invalid_coordinates_are_refused_before_any_work(string? lat, string? lng)
    {
        var client = await NewCitizenAsync();
        var (detectorCalls, photos) = (factory.Detector.Calls, PhotoCount());

        await AssertErrorAsync(await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg, lat, lng)),
            HttpStatusCode.BadRequest, "InvalidCoordinates");

        Assert.Equal((detectorCalls, photos), (factory.Detector.Calls, PhotoCount()));
    }

    [Fact]
    public async Task A_too_long_description_is_refused_before_any_work()
    {
        var client = await NewCitizenAsync();
        var (detectorCalls, photos) = (factory.Detector.Calls, PhotoCount());

        await AssertErrorAsync(
            await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg, description: new string('a', 501))),
            HttpStatusCode.BadRequest, "DescriptionTooLong");

        Assert.Equal((detectorCalls, photos), (factory.Detector.Calls, PhotoCount()));
    }

    [Fact]
    public async Task An_empty_description_is_saved_as_null()
    {
        var client = await NewCitizenAsync();
        var report = await CreatedAsync(await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg, description: "   ")));
        Assert.Null(report.Description);
    }

    [Fact]
    public async Task If_saving_fails_the_photo_is_deleted_from_disk()
    {
        // Contul e șters în timpul cererii (după verificarea sesiunii, înainte de salvare): raportul nu se mai poate
        // salva (cheia străină spre AspNetUsers). Poza deja scrisă pe disc trebuie ștearsă, ca să nu rămână orfană.
        var user = await TestAccounts.CreateAsync(factory);
        var client = await TestAccounts.LoggedInClientAsync(factory, user.Email!, TestAccounts.Password);
        var photos = PhotoCount();

        factory.Geocoder.During = () => TestAccounts.DeleteAsync(factory, user.Email!);
        HttpResponseMessage response;
        try
        {
            response = await client.PostAsync("/api/reports", Form(PhotoRulesTests.Jpeg));
        }
        finally
        {
            factory.Geocoder.During = null;
        }

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal(photos, PhotoCount());
    }

    [Fact]
    public void The_nominatim_client_identifies_the_application()
    {
        var client = factory.Services.GetRequiredService<IHttpClientFactory>().CreateClient(NominatimGeocoder.HttpClientName);

        Assert.Equal(new Uri("https://nominatim.openstreetmap.org/"), client.BaseAddress);
        Assert.StartsWith("DrumBun/1.0", client.DefaultRequestHeaders.UserAgent.ToString());
        Assert.False(Regex.IsMatch(client.DefaultRequestHeaders.UserAgent.ToString(), "@"), "fără email în User-Agent");
    }
}
