using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Geocoding;

namespace DrumBun.Api.Tests.Infrastructure;

/// <summary>Cache-ul geocodării (decorator): același loc nu se cere de două ori la Nominatim.</summary>
public sealed class CachedGeocoderTests
{
    [Fact]
    public async Task Asks_once_for_the_same_place_rounded_to_about_11_m()
    {
        var inner = new StubGeocoder();
        using var cached = new CachedGeocoder(inner);

        var first = await cached.ReverseAsync(44.31911, 23.79649, CancellationToken.None);
        var second = await cached.ReverseAsync(44.31914, 23.79651, CancellationToken.None); // ~3 m mai încolo

        Assert.Equal(1, inner.Calls);
        Assert.Equal((44.3191, 23.7965), inner.LastPoint); // cererea pleacă deja cu coordonatele rotunjite
        Assert.Equal(StubGeocoder.Default, first);
        Assert.Equal(first, second);
    }

    [Fact]
    public async Task Different_places_are_asked_separately()
    {
        var inner = new StubGeocoder();
        using var cached = new CachedGeocoder(inner);

        await cached.ReverseAsync(44.3191, 23.7965, CancellationToken.None);
        await cached.ReverseAsync(44.3200, 23.7965, CancellationToken.None);

        Assert.Equal(2, inner.Calls);
    }

    [Fact]
    public async Task A_missing_address_is_not_remembered()
    {
        // null poate fi și o cădere de moment a serviciului: data viitoare se încearcă din nou.
        var inner = new StubGeocoder { Result = null };
        using var cached = new CachedGeocoder(inner);

        Assert.Null(await cached.ReverseAsync(44.3191, 23.7965, CancellationToken.None));
        inner.Result = new Address("Strada Nouă", null);
        Assert.Equal(inner.Result, await cached.ReverseAsync(44.3191, 23.7965, CancellationToken.None));
        Assert.Equal(2, inner.Calls);
    }
}
