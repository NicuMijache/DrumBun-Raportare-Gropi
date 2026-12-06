using Microsoft.AspNetCore.Identity;

namespace DrumBun.Api.Domain;

/// <summary>
/// Contul unui utilizator: IdentityUser (email, parola criptată, roluri) plus profilul.
/// Din adresă păstrăm doar localitatea (GDPR: strict cât e nevoie).
/// </summary>
public class AppUser : IdentityUser
{
    public const int MaxNameLength = 60;
    public const int MaxCityLength = 80;

    /// <summary>Rolul care are acces la moderare.</summary>
    public const string ModeratorRole = "Moderator";

    /// <summary>Rolul care are acces la panoul de administrare (conturi și roluri).</summary>
    public const string AdminRole = "Admin";

    // null cât timp profilul nu e completat (ex. după primul login cu Google)
    public string? FirstName { get; set; }
    public string? LastName { get; set; }
    public string? City { get; set; }
}
