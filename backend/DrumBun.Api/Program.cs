using System.Text.Json.Serialization;
using DrumBun.Api.Background;
using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Infrastructure;
using DrumBun.Api.Infrastructure.Security;
using DrumBun.Api.Services;
using Microsoft.EntityFrameworkCore;

// Program.cs doar compune aplicația: ce servicii există (dependency injection) și ce rute răspund.
// Regulile de business stau în servicii și în entități, nu aici.

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers().AddJsonOptions(o =>
{
    // Statusurile apar în JSON ca text („in_verificare”), nu ca numere (0, 1, 2), exact ca în contract.
    o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    // Orele, ca toISOString() din JavaScript: „2026-12-02T12:00:00.000Z”.
    o.JsonSerializerOptions.Converters.Add(new UtcDateTimeJsonConverter());
});

// Baza de date: PostgreSQL + PostGIS (NetTopologySuite traduce coordonatele în tipuri geografice).
// Șirul de conexiune vine din user-secrets, nu din fișierele urcate în Git. Se citește abia când
// e nevoie de context, nu la pornire, ca testele să-l poată înlocui cu baza separată drumbun_test.
builder.Services.AddDbContext<AppDbContext>((services, options) =>
{
    var connectionString = services.GetRequiredService<IConfiguration>().GetConnectionString("DrumBun")
        ?? throw new InvalidOperationException(
            "Lipsește ConnectionStrings:DrumBun din user-secrets (vezi backend/README.md).");
    options.UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite());
});

// Conturi (Identity) cu cookie HttpOnly și limitarea încercărilor de logare.
builder.Services.AddDrumBunIdentity(builder.Environment);
builder.Services.AddLoginRateLimit(builder.Configuration);

// Ceasul aplicației: din TimeProvider (inclus în .NET), ca testele să poată „da ceasul înainte”.
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<ReportQueryService>();
builder.Services.AddScoped<ReportService>();
builder.Services.AddScoped<ConfirmationService>();
builder.Services.AddScoped<ModerationService>();
builder.Services.AddScoped<AdminService>();

// Job-ul de fundal: rapoartele respinse se șterg la 24 h după respingere (cu poza).
builder.Services.AddScoped<IRejectedReportsCleanup, RejectedReportsCleanup>();
builder.Services.AddOptions<RejectedCleanupOptions>().Bind(builder.Configuration.GetSection(RejectedCleanupOptions.Section))
    .Validate(o => o.IntervalMinutes > 0, "RejectedCleanup:IntervalMinutes trebuie să fie pozitiv.")
    .ValidateOnStart();
builder.Services.AddHostedService<RejectedReportsCleanupJob>();

// Crearea raportului: pozele pe disc, detectorul (deocamdată cel fals) și adresa prin Nominatim, cu cache.
builder.Services.AddReportInfrastructure(builder.Configuration);

// Regulile de business încălcate (DomainException) devin ValidationProblem cu codul din contract.
builder.Services.AddExceptionHandler<DomainExceptionHandler>();
builder.Services.AddProblemDetails();

// GET /api/health: „Healthy” dacă API-ul rulează și ajunge la baza de date.
builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("database");

var app = builder.Build();

await app.PrepareDatabaseAsync();

app.UseExceptionHandler();
app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication(); // cine e utilizatorul (din cookie)
app.UseAuthorization();  // are voie la ruta cerută?
app.MapControllers();
app.MapHealthChecks("/api/health");

app.Run();
