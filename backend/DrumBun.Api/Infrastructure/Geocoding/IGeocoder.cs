using DrumBun.Api.Domain;

namespace DrumBun.Api.Infrastructure.Geocoding;

/// <summary>Geocodarea inversă: din coordonate, adresa aproximativă (strada și zona).</summary>
public interface IGeocoder
{
    /// <summary>
    /// Adresa punctului; null dacă nu s-a găsit nimic sau serviciul n-a răspuns (raportul se creează oricum,
    /// fără adresă). Nu aruncă excepții pentru erorile serviciului extern.
    /// </summary>
    Task<Address?> ReverseAsync(double lat, double lng, CancellationToken ct);
}
