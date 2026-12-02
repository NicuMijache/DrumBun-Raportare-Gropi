using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace DrumBun.Api.Tests;

/// <summary>
/// Pornește API-ul în memorie pentru testele de integrare, legat de baza separată drumbun_test,
/// ca testele să nu atingă niciodată datele aplicației.
/// </summary>
public sealed class DrumBunFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // Șirul pentru baza de test stă în aceleași user-secrets ca al aplicației (cheia DrumBunTest).
        var secrets = new ConfigurationBuilder().AddUserSecrets<Program>().Build();
        var testDatabase = secrets.GetConnectionString("DrumBunTest")
            ?? throw new InvalidOperationException(
                "Lipsește ConnectionStrings:DrumBunTest din user-secrets (vezi backend/README.md).");

        // Sursă adăugată ultima, deci are prioritate: aplicația pornită de teste folosește drumbun_test.
        builder.ConfigureAppConfiguration(config => config.AddInMemoryCollection(
            new Dictionary<string, string?> { ["ConnectionStrings:DrumBun"] = testDatabase }));
    }
}
