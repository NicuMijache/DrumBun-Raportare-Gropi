using Microsoft.EntityFrameworkCore;

namespace DrumBun.Api.Data;

/// <summary>Pregătirea bazei la pornirea aplicației.</summary>
public static class DatabaseStartup
{
    /// <summary>
    /// În dezvoltare (și în teste), aplică automat migrațiile care lipsesc, ca baza să aibă mereu
    /// structura din cod, apoi adaugă datele de pornire (rolurile Moderator și Admin, conturile demo).
    /// În producție migrațiile se aplică explicit, nu la fiecare pornire, și nu există conturi demo.
    /// </summary>
    public static async Task PrepareDatabaseAsync(this WebApplication app)
    {
        if (!app.Environment.IsDevelopment()) return;

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.MigrateAsync();
        await DbSeeder.SeedAsync(scope.ServiceProvider);
    }
}
