using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using Microsoft.AspNetCore.Identity;

namespace DrumBun.Api.Infrastructure.Security;

/// <summary>Conturile (ASP.NET Core Identity) și cookie-ul de sesiune.</summary>
public static class IdentitySetup
{
    public const string CookieName = "DrumBun.Auth";

    /// <summary>
    /// Cât durează o sesiune: 4 ore fixe de la logare (decis 2026-12-06), fără prelungire cât e folosită.
    /// După aceea serverul răspunde 401 și frontend-ul cere o logare nouă.
    /// </summary>
    public static readonly TimeSpan SessionLifetime = TimeSpan.FromHours(4);

    public static IServiceCollection AddDrumBunIdentity(this IServiceCollection services, IHostEnvironment environment)
    {
        services.AddIdentity<AppUser, IdentityRole>(options =>
            {
                // Aceleași reguli ca în frontend: min. 8 caractere, literă mare, literă mică, cifră, simbol.
                options.Password.RequiredLength = 8;
                options.Password.RequireUppercase = true;
                options.Password.RequireLowercase = true;
                options.Password.RequireDigit = true;
                options.Password.RequireNonAlphanumeric = true;

                // Numele de utilizator e chiar emailul. Emailul e validat separat (cod InvalidEmail),
                // deci nu mai restrângem caracterele numelui de utilizator.
                options.User.RequireUniqueEmail = true;
                options.User.AllowedUserNameCharacters = "";
            })
            .AddEntityFrameworkStores<AppDbContext>();

        services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.Name = CookieName;
            options.Cookie.HttpOnly = true; // JavaScript nu poate citi cookie-ul (protecție la XSS)
            options.Cookie.SameSite = SameSiteMode.Lax; // nu pleacă la cereri POST venite de pe alte site-uri (CSRF)
            options.Cookie.SecurePolicy = environment.IsDevelopment()
                ? CookieSecurePolicy.SameAsRequest // în dezvoltare rulăm pe http://localhost
                : CookieSecurePolicy.Always;
            // Sesiune cu durată fixă: expiră la 4 ore după logare, chiar dacă utilizatorul e activ
            // (fără „sliding expiration”, care ar prelungi-o la fiecare folosire).
            options.ExpireTimeSpan = SessionLifetime;
            options.SlidingExpiration = false;

            // Identity e făcut pentru site-uri cu pagini: implicit redirecționează spre o pagină de logare.
            // Un API trebuie să răspundă cu statusul HTTP, altfel frontend-ul ar primi HTML în loc de 401.
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            // „Acces interzis” = lipsește rolul cerut de rută: Admin pentru /api/admin, Moderator pentru moderare.
            options.Events.OnRedirectToAccessDenied = context =>
                context.Request.Path.StartsWithSegments("/api/admin")
                    ? ApiProblem.WriteAsync(context.HttpContext, StatusCodes.Status403Forbidden,
                        "NotAdmin", "Doar administratorii au acces.")
                    : ApiProblem.WriteAsync(context.HttpContext, StatusCodes.Status403Forbidden,
                        "NotModerator", "Doar moderatorii au acces.");

            // Cookie-ul păstrează rolurile din momentul logării. Implicit, Identity verifică contul în bază doar
            // la 30 de minute; noi îl verificăm la fiecare cerere (ValidationInterval = 0, mai jos): un rol dat
            // sau luat de administrator contează imediat, iar un cont blocat sau șters (ștampila de securitate
            // schimbată) e scos imediat din sesiune (401). Costul: câteva interogări mici în plus pe cerere.
            // Rolurile recitite se folosesc doar pentru cererea curentă, fără să emitem un cookie nou la fiecare
            // răspuns: un cookie nou face răspunsul „no-cache”, iar pozele n-ar mai putea fi păstrate în browser.
            options.Events.OnValidatePrincipal = async context =>
            {
                await SecurityStampValidator.ValidatePrincipalAsync(context);
                context.ShouldRenew = false;
            };
        });
        services.Configure<SecurityStampValidatorOptions>(options => options.ValidationInterval = TimeSpan.Zero);

        return services;
    }
}
