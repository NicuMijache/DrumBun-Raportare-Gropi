using System.Diagnostics.CodeAnalysis;

namespace DrumBun.Api.Contracts;

// Moderarea, exact ca în frontend/src/api/types.ts (ModerationReport, ChangeStatusInput).

/// <summary>Un raport văzut de moderator: în plus, prioritatea (0–100), calculată la fiecare cerere.</summary>
public sealed record ModerationReportDto : ReportDto
{
    public required int Priority { get; init; }

    public ModerationReportDto() { } // pentru citirea JSON-ului (teste)

    /// <summary>Același raport, plus prioritatea (base(report) copiază toate câmpurile raportului).</summary>
    [SetsRequiredMembers]
    public ModerationReportDto(ReportDto report, int priority) : base(report) => Priority = priority;
}

/// <summary>
/// Corpul cererii POST /api/moderation/reports/{id}/status: <c>{ status, note? }</c>. Statusul se primește ca text
/// („verificat”) și se verifică în serviciu, ca un status necunoscut să primească un cod clar (400 InvalidStatus).
/// </summary>
public sealed record ChangeStatusRequest(string? Status, string? Note);
