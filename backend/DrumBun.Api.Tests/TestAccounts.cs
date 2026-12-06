using System.Net.Http.Json;
using DrumBun.Api.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace DrumBun.Api.Tests;

/// <summary>Conturi pentru teste: cele demo (create la pornire) și conturi noi, șterse la final.</summary>
public static class TestAccounts
{
    // Aceleași ca în frontend/src/api/mock/auth.ts și în mock.test.ts.
    public static readonly (string Email, string Password) Demo = ("demo@gropi.ro", "Demo1234!");
    public static readonly (string Email, string Password) Moderator = ("moderator@gropi.ro", "Moderator1!");
    public static readonly (string Email, string Password) Admin = ("admin@gropi.ro", "Admin1234!");

    public const string Password = "Parola123!";

    /// <summary>Un email nou la fiecare apel, ca testele să nu se încurce între ele.</summary>
    public static string NewEmail() => $"test-{Guid.NewGuid():N}@example.com";

    /// <summary>Creează direct în bază un cont de cetățean (parola: <see cref="Password"/>).</summary>
    public static async Task<AppUser> CreateAsync(DrumBunFactory factory, string? email = null)
    {
        email ??= NewEmail();
        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var user = new AppUser { UserName = email, Email = email, FirstName = "Test", LastName = "Test", City = "Craiova" };
        var result = await users.CreateAsync(user, Password);
        Assert.True(result.Succeeded, string.Join(", ", result.Errors.Select(e => e.Code)));
        return user;
    }

    /// <summary>Șterge contul (dacă există); rapoartele lui trebuie șterse înainte.</summary>
    public static async Task DeleteAsync(DrumBunFactory factory, string email)
    {
        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        if (await users.FindByEmailAsync(email) is { } user) await users.DeleteAsync(user);
    }

    /// <summary>Un client HTTP nou (cu cookie-urile lui), deja logat.</summary>
    public static async Task<HttpClient> LoggedInClientAsync(DrumBunFactory factory, string email, string password)
    {
        var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/auth/login", new { email, password });
        response.EnsureSuccessStatusCode();
        return client;
    }
}
