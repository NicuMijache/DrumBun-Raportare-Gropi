using System.ComponentModel.DataAnnotations;
using DrumBun.Api.Domain;

namespace DrumBun.Api.Contracts;

// Corpurile cererilor și răspunsurile pentru /api/auth, exact ca în frontend/src/api/types.ts.
// Limitele de lungime sunt aceleași ca în formularele din frontend.

/// <summary>Utilizatorul logat, așa cum îl vede frontend-ul (fără parolă sau alte date interne).</summary>
public sealed record UserDto(
    string Id,
    string Email,
    string? FirstName,
    string? LastName,
    string? City,
    bool HasPassword,
    bool IsModerator,
    bool IsAdmin);

public sealed record LoginRequest(
    [Required, MaxLength(256)] string Email,
    [Required] string Password);

public sealed record ProfileRequest(
    [Required, MaxLength(AppUser.MaxNameLength)] string FirstName,
    [Required, MaxLength(AppUser.MaxNameLength)] string LastName,
    [Required, MaxLength(AppUser.MaxCityLength)] string City);

public sealed record RegisterRequest(
    [Required, MaxLength(256)] string Email,
    [Required] string Password,
    [Required, MaxLength(AppUser.MaxNameLength)] string FirstName,
    [Required, MaxLength(AppUser.MaxNameLength)] string LastName,
    [Required, MaxLength(AppUser.MaxCityLength)] string City);

public sealed record ChangePasswordRequest(
    [Required] string CurrentPassword,
    [Required] string NewPassword);
