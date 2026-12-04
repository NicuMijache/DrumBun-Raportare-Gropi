using DrumBun.Api.Contracts;
using DrumBun.Api.Domain;
using DrumBun.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DrumBun.Api.Controllers;

/// <summary>
/// Moderarea: doar pentru rolul Moderator. Nelogat → 401; logat fără rol → 403 NotModerator (vezi IdentitySetup).
/// </summary>
[ApiController]
[Route("api/moderation/reports")]
[Authorize(Roles = AppUser.ModeratorRole)]
public sealed class ModerationController(ModerationService moderation) : ControllerBase
{
    /// <summary>GET /api/moderation/reports?status= → toate rapoartele (inclusiv respinse), cu prioritate.</summary>
    [HttpGet]
    public Task<IReadOnlyList<ModerationReportDto>> List([FromQuery] string? status, CancellationToken ct) =>
        moderation.ListAsync(status, Viewer.From(User), ct);

    /// <summary>POST /api/moderation/reports/{id}/status { status, note? } → raportul actualizat.</summary>
    [HttpPost("{id:guid}/status")]
    public async Task<ActionResult<ReportDto>> ChangeStatus(Guid id, ChangeStatusRequest request, CancellationToken ct) =>
        await moderation.ChangeStatusAsync(id, request, Viewer.From(User), ct) is { } report ? report : NotFound();
}
