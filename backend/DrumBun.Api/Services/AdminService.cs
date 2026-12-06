using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace DrumBun.Api.Services;

/// <summary>
/// Administrarea conturilor: lista cu roluri și activitate, rolul Moderator și blocarea.
/// Rolurile și blocarea le face ASP.NET Core Identity (UserManager); serviciul adaugă regulile
/// panoului (un administrator nu poate fi blocat) și citește lista dintr-o singură interogare.
/// </summary>
public sealed class AdminService(AppDbContext db, UserManager<AppUser> users, TimeProvider time)
{
    /// <summary>
    /// Toate conturile: întâi administratorii, apoi moderatorii, apoi restul, fiecare grupă după email.
    /// Sunt puține (zeci), deci vin toate odată; căutarea și filtrele le face frontend-ul.
    /// </summary>
    public async Task<IReadOnlyList<AdminUserDto>> ListAsync(CancellationToken ct)
    {
        var list = await QueryAsync(db.Users, ct);
        return list
            .OrderByDescending(u => u.IsAdmin)
            .ThenByDescending(u => u.IsModerator)
            .ThenBy(u => u.Email, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    /// <summary>Dă sau ia rolul Moderator. Idempotent (a doua cerere la fel nu schimbă nimic); null = contul nu există.</summary>
    public async Task<AdminUserDto?> SetModeratorAsync(string userId, bool isModerator, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(userId);
        if (user is null) return null;

        var has = await users.IsInRoleAsync(user, AppUser.ModeratorRole);
        if (isModerator && !has) EnsureSucceeded(await users.AddToRoleAsync(user, AppUser.ModeratorRole));
        if (!isModerator && has) EnsureSucceeded(await users.RemoveFromRoleAsync(user, AppUser.ModeratorRole));
        // Sesiunea lui deschisă vede noul rol la următoarea cerere (vezi IdentitySetup: ValidationInterval).
        return await ByIdAsync(userId, ct);
    }

    /// <summary>
    /// Blochează sau deblochează un cont (fără să-l șteargă: rapoartele și confirmările lui rămân).
    /// Un administrator nu poate fi blocat (409 ProtectedAccount), deci nici cel care face cererea.
    /// null = contul nu există.
    /// </summary>
    public async Task<AdminUserDto?> SetLockedAsync(string userId, bool locked, CancellationToken ct)
    {
        var user = await users.FindByIdAsync(userId);
        if (user is null) return null;

        if (locked)
        {
            if (await users.IsInRoleAsync(user, AppUser.AdminRole))
                throw new DomainException("ProtectedAccount", 409, "Contul unui administrator nu poate fi blocat.");

            // Blocarea Identity: LockoutEnd în viitor („pentru totdeauna”, până la deblocare).
            EnsureSucceeded(await users.SetLockoutEnabledAsync(user, true));
            EnsureSucceeded(await users.SetLockoutEndDateAsync(user, DateTimeOffset.MaxValue));
            // Ștampilă nouă = cookie-urile emise înainte nu mai sunt valabile: sesiunile deschise primesc 401.
            EnsureSucceeded(await users.UpdateSecurityStampAsync(user));
        }
        else
        {
            EnsureSucceeded(await users.SetLockoutEndDateAsync(user, null));
        }
        return await ByIdAsync(userId, ct);
    }

    private async Task<AdminUserDto?> ByIdAsync(string userId, CancellationToken ct) =>
        (await QueryAsync(db.Users.Where(u => u.Id == userId), ct)).SingleOrDefault();

    /// <summary>
    /// Conturile cerute, cu rolurile și numărătorile calculate de PostgreSQL (subinterogări), într-o singură cerere.
    /// </summary>
    private async Task<List<AdminUserDto>> QueryAsync(IQueryable<AppUser> accounts, CancellationToken ct)
    {
        var moderatorRoleId = await RoleIdAsync(AppUser.ModeratorRole, ct);
        var adminRoleId = await RoleIdAsync(AppUser.AdminRole, ct);
        var now = time.GetUtcNow();

        return await accounts
            .AsNoTracking()
            .Select(u => new AdminUserDto(
                u.Id,
                u.Email!,
                u.FirstName,
                u.LastName,
                u.City,
                u.PasswordHash != null,
                db.UserRoles.Any(r => r.UserId == u.Id && r.RoleId == moderatorRoleId),
                db.UserRoles.Any(r => r.UserId == u.Id && r.RoleId == adminRoleId),
                u.LockoutEnd != null && u.LockoutEnd > now,
                db.Reports.Count(r => r.AuthorId == u.Id),
                db.ReportConfirmations.Count(c => c.UserId == u.Id)))
            .ToListAsync(ct);
    }

    private Task<string?> RoleIdAsync(string role, CancellationToken ct) =>
        db.Roles.Where(r => r.Name == role).Select(r => r.Id).SingleOrDefaultAsync(ct);

    // Operațiile de mai sus nu au motive „normale” să eșueze (contul există, rolul există);
    // dacă totuși se întâmplă, e o eroare de server (500), nu o greșeală a administratorului.
    private static void EnsureSucceeded(IdentityResult result)
    {
        if (!result.Succeeded)
            throw new InvalidOperationException(
                "Identity a refuzat operația: " + string.Join(", ", result.Errors.Select(e => e.Code)));
    }
}
