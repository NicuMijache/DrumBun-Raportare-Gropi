using DrumBun.Api.Data;
using Microsoft.EntityFrameworkCore;

// Program.cs doar compune aplicația: ce servicii există (dependency injection) și ce rute răspund.
// Regulile de business stau în servicii și în entități, nu aici.

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();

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

// GET /api/health: „Healthy” dacă API-ul rulează și ajunge la baza de date.
builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("database");

var app = builder.Build();

app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/api/health");

app.Run();
