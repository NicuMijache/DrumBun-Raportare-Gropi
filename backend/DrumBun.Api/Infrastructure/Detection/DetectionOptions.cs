using DrumBun.Api.Domain;

namespace DrumBun.Api.Infrastructure.Detection;

/// <summary>
/// Setările detectorului (secțiunea „Detection” din appsettings.json). Pragurile deciziei automate, aceleași ca
/// în mock: scor ≥ 0,75 → verificat; 0,20 ≤ scor &lt; 0,75 → în verificare (la moderator); scor &lt; 0,20 → respins.
/// Pragul de respingere e jos intenționat: o groapă reală respinsă se șterge singură după 24 h (testul modelului v2).
/// </summary>
public sealed class DetectionOptions
{
    public const string Section = "Detection";

    public double ApproveAt { get; set; } = 0.75;
    public double RejectBelow { get; set; } = 0.20;

    /// <summary>Adresa ml-service (ex. http://localhost:8001). Goală = detectorul fals, fără model.</summary>
    public string? MlServiceUrl { get; set; }

    /// <summary>Cât așteptăm ml-service; după aceea raportul merge la moderator, fără scor.</summary>
    public double TimeoutSeconds { get; set; } = 10;

    /// <summary>
    /// Doar pentru detectorul fals: un scor fix (ex. 0,5 → la moderator, 0,1 → respins), ca să se vadă și celelalte
    /// rezultate. Lipsă = aprobă orice poză (scor între 0,80 și 0,97), ca mock-ul din frontend.
    /// </summary>
    public double? FakeScore { get; set; }

    public bool UsesMlService => !string.IsNullOrWhiteSpace(MlServiceUrl);

    public bool IsValid() =>
        RejectBelow is >= 0 and <= 1 && ApproveAt is >= 0 and <= 1 && RejectBelow <= ApproveAt
        && FakeScore is null or (>= 0 and <= 1)
        && TimeoutSeconds > 0
        && (!UsesMlService
            || (Uri.TryCreate(MlServiceUrl, UriKind.Absolute, out var url) && url.Scheme is "http" or "https"));

    /// <summary>Statusul inițial al raportului, după scorul detectorului. Fără scor → la moderator.</summary>
    public ReportStatus Decide(double? confidence) =>
        confidence is not { } c ? ReportStatus.Pending
        : c >= ApproveAt ? ReportStatus.Verified
        : c < RejectBelow ? ReportStatus.Rejected
        : ReportStatus.Pending;
}
