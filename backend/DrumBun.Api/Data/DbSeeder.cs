using DrumBun.Api.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace DrumBun.Api.Data;

/// <summary>
/// Datele de pornire, doar în Development: rolurile (Moderator, Admin), conturile demo și cele 30 de gropi demo,
/// aceleași ca în mock-ul din frontend (src/api/mock/auth.ts și data.ts). Se poate rula de oricâte ori:
/// ce există deja nu se schimbă.
/// </summary>
public static class DbSeeder
{
    public const string DemoEmail = "demo@gropi.ro";
    public const string ModeratorEmail = "moderator@gropi.ro";
    public const string AdminEmail = "admin@gropi.ro";

    /// <summary>Autorul gropilor demo care nu sunt ale contului demo (cont fără parolă: nu se poate loga).</summary>
    public const string DemoAuthorEmail = "cetatean@gropi.ro";

    /// <summary>Câți cetățeni demo confirmă gropi (în mock: „cetatean-0” … „cetatean-21”).</summary>
    public const int DemoConfirmers = 22;

    public static async Task SeedAsync(IServiceProvider services)
    {
        var roles = services.GetRequiredService<RoleManager<IdentityRole>>();
        foreach (var role in new[] { AppUser.ModeratorRole, AppUser.AdminRole })
            if (!await roles.RoleExistsAsync(role)) EnsureSucceeded(await roles.CreateAsync(new IdentityRole(role)));

        var users = services.GetRequiredService<UserManager<AppUser>>();
        await EnsureUserAsync(users, DemoEmail, "Demo1234!", "Ana", "Ionescu");
        await EnsureUserAsync(users, ModeratorEmail, "Moderator1!", "Elena", "Dumitrescu", AppUser.ModeratorRole);
        await EnsureUserAsync(users, AdminEmail, "Admin1234!", "Andrei", "Marin", AppUser.AdminRole);

        // Gropile demo se adaugă doar într-o bază fără niciun raport (prima pornire).
        var db = services.GetRequiredService<AppDbContext>();
        if (!await db.Reports.AnyAsync()) await SeedReportsAsync(services);
    }

    /// <summary>Șterge toate rapoartele și pune la loc gropile demo (folosit de teste, pe drumbun_test).</summary>
    public static async Task ResetReportsAsync(IServiceProvider services)
    {
        var db = services.GetRequiredService<AppDbContext>();
        await db.Reports.ExecuteDeleteAsync(); // istoricul și confirmările se șterg în cascadă
        await SeedReportsAsync(services);
    }

    private static async Task SeedReportsAsync(IServiceProvider services)
    {
        var users = services.GetRequiredService<UserManager<AppUser>>();
        var db = services.GetRequiredService<AppDbContext>();
        var now = services.GetRequiredService<TimeProvider>().GetUtcNow().UtcDateTime;

        var demo = await users.FindByEmailAsync(DemoEmail)
            ?? throw new InvalidOperationException("Contul demo lipsește.");
        var author = await EnsureUserAsync(users, DemoAuthorEmail, password: null, "Cetățean", "Demo");
        var confirmers = new List<AppUser>();
        for (var k = 1; k <= DemoConfirmers; k++)
            confirmers.Add(await EnsureUserAsync(users, $"cetatean{k:00}@gropi.ro", password: null, "Cetățean", $"{k:00}"));

        var specs = DemoReports.Generate(now);
        // Ca în mock: contul demo „deține” primele 4 gropi și prima respinsă, ca „Rapoartele mele” să nu fie goală.
        var firstRejected = specs.First(s => s.Status == ReportStatus.Rejected).Index;

        foreach (var spec in specs)
        {
            var authorId = spec.Index < 4 || spec.Index == firstRejected ? demo.Id : author.Id;
            var (_, createdAt) = spec.History[0];
            var report = Report.Create(authorId, spec.Lat, spec.Lng, spec.Description, spec.PhotoUrl,
                spec.Confidence, ReportStatus.Pending, spec.Address, createdAt);

            // Confirmările din mock (unele gropi peste 10, ca să se vadă și insigna de pe hartă), adăugate cât
            // raportul e încă „în verificare”, deci confirmabil; apoi istoricul, cu decizii automate (fără moderator).
            var count = ReportStatusRules.Confirmable.Contains(spec.Status) ? spec.Index * 7 % 23 : spec.Index * 3 % 6;
            for (var k = 0; k < count; k++) report.Confirm(confirmers[k].Id, createdAt);
            foreach (var (status, at) in spec.History.Skip(1)) report.ChangeStatus(status, note: null, changedById: null, at);

            db.Reports.Add(report);
        }
        await db.SaveChangesAsync();
    }

    /// <summary>Creează contul (cu rolurile date) dacă nu există; unul existent rămâne cum e.</summary>
    private static async Task<AppUser> EnsureUserAsync(UserManager<AppUser> users, string email, string? password,
        string firstName, string lastName, params string[] roles)
    {
        if (await users.FindByEmailAsync(email) is { } existing) return existing;

        var user = new AppUser { UserName = email, Email = email, FirstName = firstName, LastName = lastName, City = "Craiova" };
        EnsureSucceeded(password is null ? await users.CreateAsync(user) : await users.CreateAsync(user, password));
        if (roles.Length > 0) EnsureSucceeded(await users.AddToRolesAsync(user, roles));
        return user;
    }

    private static void EnsureSucceeded(IdentityResult result)
    {
        if (!result.Succeeded)
            throw new InvalidOperationException(
                "Datele de pornire nu au putut fi create: " + string.Join(", ", result.Errors.Select(e => e.Code)));
    }
}
