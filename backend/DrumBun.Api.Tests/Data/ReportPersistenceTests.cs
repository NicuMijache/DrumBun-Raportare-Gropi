using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace DrumBun.Api.Tests.Data;

/// <summary>
/// Raportul ajunge corect în PostgreSQL și înapoi (coordonate, status ca text, istoric, ore UTC).
/// Rulează pe drumbun_test; fiecare test își șterge datele la final.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class ReportPersistenceTests(DrumBunFactory factory) : IAsyncLifetime
{
    private static readonly DateTime Now = new(2026, 12, 2, 12, 0, 0, DateTimeKind.Utc);

    private AppUser _author = null!;
    private AppUser _moderator = null!;
    private readonly List<Guid> _reports = [];

    public async Task InitializeAsync()
    {
        _author = await TestAccounts.CreateAsync(factory);
        _moderator = await TestAccounts.CreateAsync(factory);
    }

    public async Task DisposeAsync()
    {
        // Întâi rapoartele (un cont cu rapoarte nu se poate șterge: Restrict), apoi conturile.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Reports.Where(r => _reports.Contains(r.Id)).ExecuteDeleteAsync();
        }
        await TestAccounts.DeleteAsync(factory, _author.Email!);
        await TestAccounts.DeleteAsync(factory, _moderator.Email!);
    }

    private Report NewReport() =>
        Report.Create(_author.Id, 44.319_123, 23.796_456, "Groapă de test.", "/api/photos/test.jpg", 0.62,
            ReportStatus.Pending, new Address("Strada Olteț 7", "Centru, Craiova"), Now);

    private async Task SaveAsync(Report report)
    {
        _reports.Add(report.Id);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Reports.Add(report);
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task Report_IsSavedAndLoaded_WithAllItsData()
    {
        var report = NewReport();
        report.ChangeStatus(ReportStatus.Verified, "  Verificată pe teren.  ", _moderator.Id, Now.AddHours(1));
        await SaveAsync(report);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var loaded = await db.Reports.Include(r => r.StatusHistory).AsNoTracking().SingleAsync(r => r.Id == report.Id);

        Assert.Equal(_author.Id, loaded.AuthorId);
        Assert.Equal(44.319_123, loaded.Lat);
        Assert.Equal(23.796_456, loaded.Lng);
        Assert.Equal(Report.Srid, loaded.Location.SRID);
        Assert.Equal(new Address("Strada Olteț 7", "Centru, Craiova"), loaded.Address);
        Assert.Equal("Groapă de test.", loaded.Description);
        Assert.Equal(ReportStatus.Verified, loaded.Status);
        Assert.Equal(0.62, loaded.Confidence); // double precision: exact aceeași valoare
        Assert.Equal(Now, loaded.CreatedAt);
        Assert.Equal(DateTimeKind.Utc, loaded.CreatedAt.Kind);

        Assert.Collection(loaded.StatusHistory,
            first =>
            {
                Assert.Equal(ReportStatus.Pending, first.Status);
                Assert.Equal(Now, first.At);
                Assert.Null(first.ChangedById);
            },
            second =>
            {
                Assert.Equal(ReportStatus.Verified, second.Status);
                Assert.Equal(Now.AddHours(1), second.At);
                Assert.Equal("Verificată pe teren.", second.Note);
                Assert.Equal(_moderator.Id, second.ChangedById);
            });

        // În tabel, statusul e textul din contract, nu un număr.
        var stored = await db.Database
            .SqlQuery<string>($"""SELECT "Status" AS "Value" FROM "Reports" WHERE "Id" = {report.Id}""")
            .SingleAsync();
        Assert.Equal("verificat", stored);
    }

    [Fact]
    public async Task DeletingAReport_AlsoDeletesItsHistory()
    {
        var report = NewReport();
        await SaveAsync(report);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Reports.Where(r => r.Id == report.Id).ExecuteDeleteAsync();

        Assert.False(await db.ReportStatusHistory.AnyAsync(h => h.ReportId == report.Id));
    }

    [Fact]
    public async Task ReportOfUnknownAuthor_IsRefusedByTheDatabase()
    {
        var orphan = Report.Create("cont-inexistent", 44.3, 23.8, null, "/api/photos/x.jpg", 0.5,
            ReportStatus.Pending, null, Now);

        var error = await Assert.ThrowsAnyAsync<Exception>(() => SaveAsync(orphan));
        Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, FindPostgresError(error)?.SqlState);
    }

    [Fact]
    public async Task AccountWithReports_CannotBeDeleted()
    {
        await SaveAsync(NewReport());

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var error = await Assert.ThrowsAnyAsync<Exception>(() => db.Users.Where(u => u.Id == _author.Id).ExecuteDeleteAsync());
        // ON DELETE RESTRICT are codul lui propriu în PostgreSQL (23001), diferit de 23503.
        Assert.Equal(PostgresErrorCodes.RestrictViolation, FindPostgresError(error)?.SqlState);
    }

    /// <summary>Eroarea venită de la PostgreSQL (EF o poate împacheta într-o altă excepție).</summary>
    private static PostgresException? FindPostgresError(Exception? error)
    {
        while (error is not null and not PostgresException) error = error.InnerException;
        return error as PostgresException;
    }
}
