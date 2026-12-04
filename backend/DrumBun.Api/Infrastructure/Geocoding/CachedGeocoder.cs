using DrumBun.Api.Domain;
using Microsoft.Extensions.Caching.Memory;

namespace DrumBun.Api.Infrastructure.Geocoding;

/// <summary>
/// Decorator: același <see cref="IGeocoder"/>, dar ține minte rezultatele, ca să nu întrebăm Nominatim de două ori
/// despre același loc. Coordonatele se rotunjesc la 4 zecimale (~11 m), ca în frontend, deci și punctele foarte
/// apropiate folosesc același rezultat. Geocodorul din interior nu știe nimic de cache (separarea responsabilităților).
/// </summary>
public sealed class CachedGeocoder(IGeocoder inner) : IGeocoder, IDisposable
{
    public const int MaxEntries = 10_000;
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(7);

    // Un cache doar al geocodării, cu număr limitat de intrări (memoria serverului nu crește la nesfârșit).
    private readonly MemoryCache _cache = new(new MemoryCacheOptions { SizeLimit = MaxEntries });

    public async Task<Address?> ReverseAsync(double lat, double lng, CancellationToken ct)
    {
        var key = (Lat: Round(lat), Lng: Round(lng));
        if (_cache.TryGetValue(key, out Address? cached)) return cached;

        var address = await inner.ReverseAsync(key.Lat, key.Lng, ct);
        // null poate însemna și „serviciul n-a răspuns acum”: nu-l ținem minte, se încearcă din nou data viitoare.
        if (address is not null)
            _cache.Set(key, address, new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = Lifetime });
        return address;
    }

    public static double Round(double value) => Math.Round(value, 4, MidpointRounding.AwayFromZero);

    public void Dispose() => _cache.Dispose();
}
