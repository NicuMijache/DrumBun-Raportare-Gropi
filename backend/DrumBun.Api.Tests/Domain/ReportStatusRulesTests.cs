using System.Text.Json;
using System.Text.Json.Serialization;
using DrumBun.Api.Domain;

namespace DrumBun.Api.Tests.Domain;

/// <summary>Statusurile au exact textele din contract, în JSON și în baza de date.</summary>
public sealed class ReportStatusRulesTests
{
    private static readonly JsonSerializerOptions Json = new() { Converters = { new JsonStringEnumConverter() } };

    [Theory]
    [InlineData(ReportStatus.Pending, "in_verificare")]
    [InlineData(ReportStatus.Verified, "verificat")]
    [InlineData(ReportStatus.InRepair, "in_reparatie")]
    [InlineData(ReportStatus.Repaired, "reparat")]
    [InlineData(ReportStatus.Rejected, "respins")]
    public void Status_HasTheContractText_InJsonAndInDatabase(ReportStatus status, string code)
    {
        Assert.Equal($"\"{code}\"", JsonSerializer.Serialize(status, Json));
        Assert.Equal(status, JsonSerializer.Deserialize<ReportStatus>($"\"{code}\"", Json));
        Assert.Equal(code, ReportStatusRules.ToCode(status));
        Assert.True(ReportStatusRules.TryParse(code, out var parsed));
        Assert.Equal(status, parsed);
    }

    [Theory]
    [InlineData("Verified")]
    [InlineData("VERIFICAT")]
    [InlineData("")]
    [InlineData(null)]
    public void TryParse_UnknownText_ReturnsFalse(string? code) =>
        Assert.False(ReportStatusRules.TryParse(code, out _));

    [Fact]
    public void Confirmable_AreOnlyTheActiveStatuses() =>
        Assert.Equal(
            new HashSet<ReportStatus> { ReportStatus.Pending, ReportStatus.Verified, ReportStatus.InRepair },
            ReportStatusRules.Confirmable);
}
