using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Detection;
using DrumBun.Api.Infrastructure.Geocoding;

namespace DrumBun.Api.Tests;

// Înlocuitori pentru serviciile externe în testele de integrare: scorul și adresa le alege testul, iar testele
// nu ies niciodată pe internet (Nominatim). Funcționează pentru că API-ul depinde doar de interfețe.

/// <summary>Detector cu scorul ales de test (sau o problemă: „ml-service e oprit”); numără apelurile.</summary>
public sealed class StubDetector : IDetector
{
    public double Score { get; set; } = 0.9;

    /// <summary>Dacă e setată, detectorul nu dă scor, ci această problemă (ca YoloDetector când ml-service pică).</summary>
    public string? Problem { get; set; }

    public int Calls { get; private set; }

    public Task<DetectionResult> ScoreAsync(ReadOnlyMemory<byte> photo, CancellationToken ct)
    {
        Calls++;
        return Task.FromResult(Problem is null ? DetectionResult.Scored(Score) : DetectionResult.Failed(Problem));
    }
}

/// <summary>Geocodor cu adresa aleasă de test (null = „n-a găsit nimic”); numără apelurile.</summary>
public sealed class StubGeocoder : IGeocoder
{
    public static readonly Address Default = new("Strada Olteț 7", "Centru, Craiova");

    public Address? Result { get; set; } = Default;
    public int Calls { get; private set; }
    public (double Lat, double Lng)? LastPoint { get; private set; }

    /// <summary>Opțional: ceva ce se întâmplă „în timpul” cererii care geocodează (ex. contul e șters între timp).</summary>
    public Func<Task>? During { get; set; }

    public async Task<Address?> ReverseAsync(double lat, double lng, CancellationToken ct)
    {
        Calls++;
        LastPoint = (lat, lng);
        if (During is { } during) await during();
        return Result;
    }
}
