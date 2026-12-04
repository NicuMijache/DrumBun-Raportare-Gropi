using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using Microsoft.AspNetCore.Identity;

namespace DrumBun.Api.Infrastructure.Security;

/// <summary>Conturile (ASP.NET Core Identity) și cookie-ul de sesiune.</summary>
public static class IdentitySetup
{
    public const string CookieName = "DrumBun.Auth";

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
            options.ExpireTimeSpan = TimeSpan.FromDays(14);
            options.SlidingExpiration = true;

            // Identity e făcut pentru site-uri cu pagini: implicit redirecționează spre o pagină de logare.
            // Un API trebuie să răspundă cu statusul HTTP, altfel frontend-ul ar primi HTML în loc de 401.
            options.Events.OnRedirectToLogin = context =>
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            };
            // Singurele rute cu rol sunt cele de moderare, deci „acces interzis” = nu e moderator.
            options.Events.OnRedirectToAccessDenied = context =>
                Results.ValidationProblem(
                        new Dictionary<string, string[]> { ["NotModerator"] = ["Doar moderatorii au acces."] },
                        statusCode: StatusCodes.Status403Forbidden)
                    .ExecuteAsync(context.HttpContext);
        });

        return services;
    }
}
