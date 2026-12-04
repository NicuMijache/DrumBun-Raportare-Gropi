using DrumBun.Api.Domain;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace DrumBun.Api.Data;

/// <summary>
/// Accesul la baza de date prin EF Core: aici se descrie cum ajung entitățile în tabele.
/// Structura tabelelor ajunge în bază prin migrații (folderul Migrations).
/// Moștenește IdentityDbContext, care adaugă tabelele de conturi și roluri (AspNetUsers, AspNetRoles, ...).
/// </summary>
public class AppDbContext(DbContextOptions<AppDbContext> options) : IdentityDbContext<AppUser>(options)
{
    public DbSet<Report> Reports => Set<Report>();
    public DbSet<ReportStatusChange> ReportStatusHistory => Set<ReportStatusChange>();
    public DbSet<ReportConfirmation> ReportConfirmations => Set<ReportConfirmation>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        base.OnModelCreating(model);

        // Tipurile geografice vin din PostGIS (extensia e instalată de backend/database/setup.sql).
        model.HasPostgresExtension("postgis");

        model.Entity<AppUser>(user =>
        {
            user.Property(u => u.FirstName).HasMaxLength(AppUser.MaxNameLength);
            user.Property(u => u.LastName).HasMaxLength(AppUser.MaxNameLength);
            user.Property(u => u.City).HasMaxLength(AppUser.MaxCityLength);
        });

        model.Entity<Report>(report =>
        {
            report.ToTable("Reports");
            report.HasKey(r => r.Id);
            report.Property(r => r.Id).ValueGeneratedNever(); // Guid generat de Report.Create

            // Restrict: un cont cu rapoarte nu se poate șterge din greșeală împreună cu ele.
            report.Property(r => r.AuthorId).IsRequired();
            report.HasOne<AppUser>().WithMany().HasForeignKey(r => r.AuthorId).OnDelete(DeleteBehavior.Restrict);
            report.HasIndex(r => r.AuthorId); // „Rapoartele mele”

            // geography = distanțe în metri pe suprafața Pământului (pentru /nearby);
            // indexul GiST face rapide căutările pe hartă (bbox) și după distanță.
            report.Property(r => r.Location).HasColumnType("geography (point, 4326)").IsRequired();
            report.HasIndex(r => r.Location).HasMethod("gist");

            report.Property(r => r.AddressStreet).HasMaxLength(Report.MaxAddressLength);
            report.Property(r => r.AddressArea).HasMaxLength(Report.MaxAddressLength);
            report.Property(r => r.Description).HasMaxLength(Report.MaxDescriptionLength);
            report.Property(r => r.PhotoUrl).HasMaxLength(300).IsRequired();
            report.Property(r => r.Status).HasConversion(StatusConverter).HasMaxLength(20);
            // double precision (nu real): valorile rămân identice cu cele din JavaScript, deci și prioritatea.
            report.Property(r => r.Confidence).HasColumnType("double precision");

            // Versiunea rândului, pentru moderatori care schimbă statusul în același timp (concurență optimistă):
            // la salvare, EF verifică „WHERE xmin = versiunea citită”; dacă între timp altcineva a modificat raportul,
            // nu se salvează nimic (409). xmin e o coloană de sistem pe care PostgreSQL o are deja în orice tabel,
            // deci nu se adaugă nicio coloană. Proprietate „shadow”: există doar pentru EF, nu în clasa Report.
            report.Property<uint>("Version").IsRowVersion();

            // Proprietăți calculate în C#, nu coloane.
            report.Ignore(r => r.Lat);
            report.Ignore(r => r.Lng);
            report.Ignore(r => r.Address);

            // Istoricul și confirmările se șterg odată cu raportul (cascade).
            report.HasMany(r => r.StatusHistory).WithOne().HasForeignKey(h => h.ReportId).OnDelete(DeleteBehavior.Cascade);
            report.Navigation(r => r.StatusHistory).UsePropertyAccessMode(PropertyAccessMode.Field);
            report.HasMany(r => r.Confirmations).WithOne().HasForeignKey(c => c.ReportId).OnDelete(DeleteBehavior.Cascade);
            report.Navigation(r => r.Confirmations).UsePropertyAccessMode(PropertyAccessMode.Field);
        });

        model.Entity<ReportStatusChange>(change =>
        {
            change.ToTable("ReportStatusHistory");
            change.HasKey(h => h.Id);
            change.Property(h => h.Status).HasConversion(StatusConverter).HasMaxLength(20);
            change.Property(h => h.Note).HasMaxLength(Report.MaxNoteLength);
            // Dacă se șterge contul moderatorului, istoricul rămâne (fără cine a schimbat).
            change.HasOne<AppUser>().WithMany().HasForeignKey(h => h.ChangedById).OnDelete(DeleteBehavior.SetNull);
        });

        model.Entity<ReportConfirmation>(confirmation =>
        {
            confirmation.ToTable("ReportConfirmations");
            // Cheia primară pe pereche: aceeași persoană nu poate confirma de două ori.
            confirmation.HasKey(c => new { c.ReportId, c.UserId });
            // Confirmările unui cont șters dispar odată cu el.
            confirmation.HasOne<AppUser>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Cascade);
        });
    }

    // Statusul se salvează ca textul din contract („in_verificare”), ușor de citit direct în bază.
    private static readonly ValueConverter<ReportStatus, string>
        StatusConverter = new(status => ReportStatusRules.ToCode(status), code => ReportStatusRules.Parse(code));
}
