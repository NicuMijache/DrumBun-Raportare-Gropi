using System.Net;
using DrumBun.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace DrumBun.Api.Tests;

/// <summary>Testele de „sănătate”: API-ul pornește, ajunge la bază și folosește baza de test.</summary>
[Collection(ApiCollection.Name)]
public sealed class HealthTests(DrumBunFactory factory)
{
    [Fact]
    public async Task Health_ReturnsHealthy_WhenDatabaseIsReachable()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/api/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public void Tests_UseTheSeparateTestDatabase()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        Assert.Equal("drumbun_test", db.Database.GetDbConnection().Database);
    }
}
