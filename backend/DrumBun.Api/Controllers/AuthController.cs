using DrumBun.Api.Contracts;
using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace DrumBun.Api.Controllers;

/// <summary>
/// Contul utilizatorului: logare, cont nou, profil, parolă. Munca o face ASP.NET Core Identity
/// (UserManager = conturile, SignInManager = cookie-ul de sesiune); controller-ul doar traduce HTTP.
/// </summary>
[ApiController]
[Route("api/auth")]
[Authorize]
public sealed class AuthController(UserManager<AppUser> users, SignInManager<AppUser> signIn) : ControllerBase
{
    /// <summary>Utilizatorul logat; 401 dacă nu e nimeni logat (frontend-ul tratează asta ca „nelogat”).</summary>
    [HttpGet("me")]
    public async Task<ActionResult<UserDto>> Me()
    {
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized(); // contul a fost șters între timp
        return await ToDtoAsync(user);
    }

    /// <summary>Cont nou; utilizatorul rămâne logat imediat (cookie).</summary>
    [HttpPost("register")]
    [AllowAnonymous]
    public async Task<ActionResult<UserDto>> Register(RegisterRequest request)
    {
        var email = request.Email.Trim();
        var user = new AppUser
        {
            UserName = email,
            Email = email,
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            City = request.City.Trim(),
        };

        var result = await users.CreateAsync(user, request.Password);
        if (!result.Succeeded) return IdentityProblem(result.Errors);

        await signIn.SignInAsync(user, isPersistent: true);
        return await ToDtoAsync(user);
    }

    /// <summary>Logare cu email și parolă; 401 la date greșite, 403 AccountLocked la cont blocat, 429 la prea multe încercări.</summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(LoginRateLimitOptions.Policy)]
    public async Task<ActionResult<UserDto>> Login(LoginRequest request)
    {
        // Un cont doar prin Google nu are parolă, deci CheckPasswordAsync dă false și pentru el.
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null || !await users.CheckPasswordAsync(user, request.Password)) return Unauthorized();

        // Contul blocat de un administrator. Verificăm abia după parolă, ca blocarea să nu-i fie
        // dezvăluită cuiva care nu cunoaște parola.
        if (await users.IsLockedOutAsync(user))
        {
            ModelState.AddModelError("AccountLocked", "Contul a fost blocat de un administrator.");
            return ValidationProblem(statusCode: StatusCodes.Status403Forbidden, modelStateDictionary: ModelState);
        }

        await signIn.SignInAsync(user, isPersistent: true);
        return await ToDtoAsync(user);
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout()
    {
        await signIn.SignOutAsync();
        return NoContent();
    }

    /// <summary>Completarea / editarea profilului.</summary>
    [HttpPut("me")]
    public async Task<ActionResult<UserDto>> UpdateProfile(ProfileRequest request)
    {
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();

        user.FirstName = request.FirstName.Trim();
        user.LastName = request.LastName.Trim();
        user.City = request.City.Trim();
        var result = await users.UpdateAsync(user);
        if (!result.Succeeded) return IdentityProblem(result.Errors);

        return await ToDtoAsync(user);
    }

    /// <summary>Schimbarea parolei; 400 PasswordMismatch dacă parola actuală e greșită, plus codurile parolei noi.</summary>
    [HttpPost("password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request)
    {
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();

        // Ca în mock: spunem deodată și că parola actuală e greșită, și ce reguli încalcă cea nouă
        // (Identity singur s-ar opri la prima problemă).
        var errors = new List<IdentityError>();
        foreach (var validator in users.PasswordValidators)
            errors.AddRange((await validator.ValidateAsync(users, user, request.NewPassword)).Errors);
        if (!await users.CheckPasswordAsync(user, request.CurrentPassword))
            errors.Add(users.ErrorDescriber.PasswordMismatch());
        if (errors.Count > 0) return IdentityProblem(errors);

        var result = await users.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded) return IdentityProblem(result.Errors);

        // Parola nouă schimbă „ștampila de securitate” a contului; reînnoim cookie-ul sesiunii curente.
        await signIn.RefreshSignInAsync(user);
        return NoContent();
    }

    private async Task<UserDto> ToDtoAsync(AppUser user) => new(
        user.Id,
        user.Email!,
        user.FirstName,
        user.LastName,
        user.City,
        HasPassword: user.PasswordHash is not null,
        IsModerator: await users.IsInRoleAsync(user, AppUser.ModeratorRole),
        IsAdmin: await users.IsInRoleAsync(user, AppUser.AdminRole));

    /// <summary>Erorile Identity ca ValidationProblem: { "errors": { "DuplicateEmail": [...] } }.</summary>
    private ActionResult IdentityProblem(IEnumerable<IdentityError> errors)
    {
        foreach (var error in errors)
        {
            // Numele de utilizator e chiar emailul, deci erorile lui sunt, pentru frontend, erori de email.
            var code = error.Code switch
            {
                "DuplicateUserName" => "DuplicateEmail",
                "InvalidUserName" => "InvalidEmail",
                _ => error.Code,
            };
            if (!ModelState.ContainsKey(code)) ModelState.AddModelError(code, error.Description);
        }
        return ValidationProblem(ModelState);
    }
}
