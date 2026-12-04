using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Infrastructure.Security;

/// <summary>Câte încercări de logare are o adresă IP într-un interval (secțiunea „LoginRateLimit” din configurare).</summary>
public sealed class LoginRateLimitOptions
{
    public const string Section = "LoginRateLimit";

    /// <summary>Numele politicii, pus pe acțiunea de logare cu [EnableRateLimiting].</summary>
    public const string Policy = "login";

    public int PermitLimit { get; set; } = 5;
    public int WindowSeconds { get; set; } = 60;
}

/// <summary>
/// Limitează încercările de logare, împotriva ghicirii parolei prin încercări repetate (brute force).
/// Folosește limitatorul inclus în ASP.NET Core; peste limită răspunde 429 Too Many Requests.
/// </summary>
public static class LoginRateLimit
{
    public static IServiceCollection AddLoginRateLimit(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<LoginRateLimitOptions>(configuration.GetSection(LoginRateLimitOptions.Section));

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests; // implicit ar fi 503
            options.AddPolicy(LoginRateLimitOptions.Policy, context =>
            {
                var limits = context.RequestServices.GetRequiredService<IOptions<LoginRateLimitOptions>>().Value;
                // „Fereastră fixă” pe adresa IP: cel mult PermitLimit încercări la fiecare WindowSeconds secunde.
                return RateLimitPartition.GetFixedWindowLimiter(
                    context.Connection.RemoteIpAddress?.ToString() ?? "necunoscut",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = limits.PermitLimit,
                        Window = TimeSpan.FromSeconds(limits.WindowSeconds),
                        QueueLimit = 0,
                    });
            });
        });

        return services;
    }
}
