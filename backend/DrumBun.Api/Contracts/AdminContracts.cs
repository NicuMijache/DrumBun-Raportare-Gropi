namespace DrumBun.Api.Contracts;

// Panoul de administrare, exact ca în frontend/src/api/types.ts (AdminUser).

/// <summary>Un cont, așa cum îl vede administratorul: datele de profil, rolurile, starea și activitatea.</summary>
/// <param name="IsLocked">Blocat de un administrator: nu se mai poate loga, iar sesiunile deschise se închid.</param>
/// <param name="Reports">Câte rapoarte a creat.</param>
/// <param name="Confirmations">Câte gropi ale altora a confirmat („Am văzut-o și eu”).</param>
public sealed record AdminUserDto(
    string Id,
    string Email,
    string? FirstName,
    string? LastName,
    string? City,
    bool HasPassword,
    bool IsModerator,
    bool IsAdmin,
    bool IsLocked,
    int Reports,
    int Confirmations);
