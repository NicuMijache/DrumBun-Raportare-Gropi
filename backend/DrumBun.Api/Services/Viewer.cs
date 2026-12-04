using System.Security.Claims;
using DrumBun.Api.Domain;

namespace DrumBun.Api.Services;

/// <summary>
/// Cine face cererea: de el depind câmpurile isMine, confirmedByMe, vizibilitatea notelor și a respinselor.
/// </summary>
public sealed record Viewer(string UserId, bool IsModerator)
{
    /// <summary>Din utilizatorul logat (cookie-ul Identity conține id-ul și rolurile).</summary>
    public static Viewer From(ClaimsPrincipal user) => new(
        user.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? throw new InvalidOperationException("Cererea nu are un utilizator logat."),
        user.IsInRole(AppUser.ModeratorRole));
}
