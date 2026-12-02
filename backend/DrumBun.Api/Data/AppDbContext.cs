using Microsoft.EntityFrameworkCore;

namespace DrumBun.Api.Data;

/// <summary>
/// Accesul la baza de date prin EF Core. Tabelele (rapoarte, istoricul statusurilor, confirmări,
/// conturi) se adaugă aici pe măsură ce construim domeniul; structura lor ajunge în bază prin migrații.
/// </summary>
public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
}
