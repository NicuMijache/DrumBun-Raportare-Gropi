using System.Globalization;
using System.Text.Json;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;

namespace DrumBun.Api.Tests.Data;

/// <summary>
/// Gropile demo din backend sunt identice cu cele din mock-ul frontend-ului. Instantaneul
/// demo-reports.expected.json e generat chiar din frontend/src/api/mock/data.ts (cu Node), deci orice
/// diferență de generator, ordine a apelurilor sau rotunjire apare aici.
/// </summary>
public sealed class DemoReportsTests
{
    private static readonly DateTime Now = new(2026, 12, 2, 12, 0, 0, DateTimeKind.Utc);

    private static JsonElement[] Expected() =>
        JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Data", "demo-reports.expected.json")))
            .RootElement.EnumerateArray().ToArray();

    private static string Iso(DateTime t) => t.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);

    [Fact]
    public void Generate_MatchesTheFrontendMock_FieldByField()
    {
        var expected = Expected();
        var specs = DemoReports.Generate(Now);

        Assert.Equal(expected.Length, specs.Count);
        for (var i = 0; i < specs.Count; i++)
        {
            var e = expected[i];
            var s = specs[i];
            // Aceleași operații în virgulă mobilă ca în JavaScript → exact aceleași numere, nu doar „apropiate”.
            Assert.Equal(e.GetProperty("lat").GetDouble(), s.Lat);
            Assert.Equal(e.GetProperty("lng").GetDouble(), s.Lng);
            Assert.Equal(e.GetProperty("confidence").GetDouble(), s.Confidence);
            Assert.Equal(e.GetProperty("status").GetString(), ReportStatusRules.ToCode(s.Status));
            Assert.Equal(e.GetProperty("description").GetString(), s.Description);
            Assert.Equal(e.GetProperty("photoUrl").GetString(), s.PhotoUrl);
            Assert.Equal(e.GetProperty("street").GetString(), s.Address.Street);
            Assert.Equal(e.GetProperty("area").GetString(), s.Address.Area);
            Assert.Equal(
                e.GetProperty("history").EnumerateArray().Select(h => h.GetString()),
                s.History.Select(h => ReportStatusRules.ToCode(h.Status)));

            // Orele fixe (toate, mai puțin la respinse, care depind de „acum”).
            if (e.GetProperty("historyAt").ValueKind == JsonValueKind.Array)
                Assert.Equal(
                    e.GetProperty("historyAt").EnumerateArray().Select(h => h.GetString()),
                    s.History.Select(h => Iso(h.At)));
        }
    }

    [Fact]
    public void RejectedReports_AreRecent_SoTheyHaveNotExpiredYet()
    {
        var rejected = DemoReports.Generate(Now).Where(s => s.Status == ReportStatus.Rejected).ToList();

        Assert.NotEmpty(rejected);
        Assert.All(rejected, s =>
        {
            var (_, created) = s.History[0];
            var (_, rejectedAt) = s.History[^1];
            Assert.InRange(created, Now.AddHours(-21), Now.AddHours(-3));
            Assert.InRange(rejectedAt, created, created.AddHours(1));
        });
    }
}
