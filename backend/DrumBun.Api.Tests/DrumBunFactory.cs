using DrumBun.Api.Background;
using DrumBun.Api.Data;
using DrumBun.Api.Infrastructure.Detection;
using DrumBun.Api.Infrastructure.Geocoding;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace DrumBun.Api.Tests;

/// <summary>
/// Pornește API-ul în memorie pentru testele de integrare, legat de baza separată drumbun_test,
/// ca testele să nu atingă niciodată datele aplicației. Pozele merg într-un folder temporar, detectorul și
/// geocodarea sunt înlocuite cu variante de test (fără internet), iar job-ul de ștergere nu pornește singur.
/// </summary>
public sealed class DrumBunFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public StubDetector Detector { get; } = new();
    public StubGeocoder Geocoder { get; } = new();

    /// <summary>Folderul pozelor pentru această rulare; se șterge la final.</summary>
    public string PhotosFolder { get; } = Path.Combine(Path.GetTempPath(), $"drumbun-test-photos-{Guid.NewGuid():N}");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // Șirul pentru baza de test stă în aceleași user-secrets ca al aplicației (cheia DrumBunTest).
        var secrets = new ConfigurationBuilder().AddUserSecrets<Program>().Build();
        var testDatabase = secrets.GetConnectionString("DrumBunTest")
            ?? throw new InvalidOperationException(
                "Lipsește ConnectionStrings:DrumBunTest din user-secrets (vezi backend/README.md).");

        // Sursă adăugată ultima, deci are prioritate: aplicația pornită de teste folosește drumbun_test.
        builder.ConfigureAppConfiguration(config => config.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:DrumBun"] = testDatabase,
            // Testele se loghează de multe ori la rând; limita reală se testează separat (AuthTests).
            ["LoginRateLimit:PermitLimit"] = "10000",
            ["Photos:Folder"] = PhotosFolder,
        }));

        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IDetector>();
            services.AddSingleton<IDetector>(Detector);
            services.RemoveAll<IGeocoder>();
            services.AddSingleton<IGeocoder>(Geocoder);
            // Fără job-ul automat de ștergere: ar putea șterge date în mijlocul altor teste.
            // Ștergerea se testează direct (RejectedReportsCleanupTests, RejectedReportsCleanupJobTests).
            services.Remove(services.Single(d => d.ImplementationType == typeof(RejectedReportsCleanupJob)));
        });
    }

    /// <summary>
    /// La începutul fiecărei rulări: aceleași 30 de gropi demo ca în mock, generate pentru momentul de acum
    /// (respinsele trebuie să fie recente, altfel ar fi deja expirate).
    /// </summary>
    public async Task InitializeAsync()
    {
        using var scope = Services.CreateScope(); // Services pornește aplicația (migrații + date de pornire)
        await DbSeeder.ResetReportsAsync(scope.ServiceProvider);
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        if (Directory.Exists(PhotosFolder)) Directory.Delete(PhotosFolder, recursive: true);
    }
}
