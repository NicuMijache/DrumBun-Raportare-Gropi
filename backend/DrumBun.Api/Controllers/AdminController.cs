using DrumBun.Api.Contracts;
using DrumBun.Api.Domain;
using DrumBun.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DrumBun.Api.Controllers;

/// <summary>
/// Panoul de administrare: doar pentru rolul Admin. Nelogat → 401; logat fără rol → 403 NotAdmin (vezi IdentitySetup).
/// Rolul se pune / se scoate cu POST / DELETE pe aceeași adresă; ambele întorc contul actualizat.
/// </summary>
[ApiController]
[Route("api/admin/users")]
[Authorize(Roles = AppUser.AdminRole)]
public sealed class AdminController(AdminService admin) : ControllerBase
{
    /// <summary>GET /api/admin/users → toate conturile, cu roluri, stare și activitate.</summary>
    [HttpGet]
    public Task<IReadOnlyList<AdminUserDto>> List(CancellationToken ct) => admin.ListAsync(ct);

    /// <summary>POST /api/admin/users/{id}/moderator → îi dă rolul Moderator.</summary>
    [HttpPost("{id}/moderator")]
    public Task<ActionResult<AdminUserDto>> GrantModerator(string id, CancellationToken ct) =>
        OrNotFound(admin.SetModeratorAsync(id, isModerator: true, ct));

    /// <summary>DELETE /api/admin/users/{id}/moderator → îi ia rolul Moderator.</summary>
    [HttpDelete("{id}/moderator")]
    public Task<ActionResult<AdminUserDto>> RevokeModerator(string id, CancellationToken ct) =>
        OrNotFound(admin.SetModeratorAsync(id, isModerator: false, ct));

    /// <summary>POST /api/admin/users/{id}/lock → blochează contul (409 ProtectedAccount pentru un administrator).</summary>
    [HttpPost("{id}/lock")]
    public Task<ActionResult<AdminUserDto>> Lock(string id, CancellationToken ct) =>
        OrNotFound(admin.SetLockedAsync(id, locked: true, ct));

    /// <summary>DELETE /api/admin/users/{id}/lock → deblochează contul.</summary>
    [HttpDelete("{id}/lock")]
    public Task<ActionResult<AdminUserDto>> Unlock(string id, CancellationToken ct) =>
        OrNotFound(admin.SetLockedAsync(id, locked: false, ct));

    private async Task<ActionResult<AdminUserDto>> OrNotFound(Task<AdminUserDto?> action) =>
        await action is { } user ? user : NotFound();
}
