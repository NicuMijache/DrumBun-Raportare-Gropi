using System.Text.Json.Serialization;

namespace DrumBun.Api.Domain;

/// <summary>
/// Statusul unui raport. În JSON și în baza de date apare ca textul din contract
/// („in_verificare”, „verificat”, ...), exact ca în frontend/src/api/types.ts.
/// </summary>
public enum ReportStatus
{
    [JsonStringEnumMemberName("in_verificare")] Pending,
    [JsonStringEnumMemberName("verificat")] Verified,
    [JsonStringEnumMemberName("in_reparatie")] InRepair,
    [JsonStringEnumMemberName("reparat")] Repaired,
    [JsonStringEnumMemberName("respins")] Rejected,
}

/// <summary>Regulile legate de statusuri, într-un singur loc (aceleași ca în types.ts).</summary>
public static class ReportStatusRules
{
    /// <summary>Schimbările pe care le poate face un moderator: din statusul curent → în care (STATUS_TRANSITIONS).</summary>
    public static readonly IReadOnlyDictionary<ReportStatus, ReportStatus[]> AllowedTransitions =
        new Dictionary<ReportStatus, ReportStatus[]>
        {
            [ReportStatus.Pending] = [ReportStatus.Verified, ReportStatus.Rejected],
            [ReportStatus.Verified] = [ReportStatus.InRepair, ReportStatus.Rejected],
            [ReportStatus.InRepair] = [ReportStatus.Repaired],
            [ReportStatus.Repaired] = [],
            // moderatorul poate anula o respingere greșită a detectorului
            [ReportStatus.Rejected] = [ReportStatus.Verified],
        };

    /// <summary>Statusurile la care o groapă mai poate fi confirmată (CONFIRMABLE).</summary>
    public static readonly IReadOnlySet<ReportStatus> Confirmable =
        new HashSet<ReportStatus> { ReportStatus.Pending, ReportStatus.Verified, ReportStatus.InRepair };

    public static bool CanChange(ReportStatus from, ReportStatus to) => AllowedTransitions[from].Contains(to);

    /// <summary>Textul din contract al unui status (folosit și la salvarea în baza de date).</summary>
    public static string ToCode(ReportStatus status) => status switch
    {
        ReportStatus.Pending => "in_verificare",
        ReportStatus.Verified => "verificat",
        ReportStatus.InRepair => "in_reparatie",
        ReportStatus.Repaired => "reparat",
        ReportStatus.Rejected => "respins",
        _ => throw new ArgumentOutOfRangeException(nameof(status), status, null),
    };

    /// <summary>Statusul pentru un text din contract (ex. „?status=in_verificare”); false dacă nu există.</summary>
    public static bool TryParse(string? code, out ReportStatus status)
    {
        foreach (var candidate in Enum.GetValues<ReportStatus>())
        {
            if (ToCode(candidate) == code)
            {
                status = candidate;
                return true;
            }
        }
        status = default;
        return false;
    }

    public static ReportStatus Parse(string code) =>
        TryParse(code, out var status) ? status : throw new FormatException($"Status necunoscut: „{code}”.");
}
