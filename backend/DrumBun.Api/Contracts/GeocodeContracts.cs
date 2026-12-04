using DrumBun.Api.Domain;

namespace DrumBun.Api.Contracts;

/// <summary>
/// Răspunsul pentru pinul din frontend, în forma Nominatim (<c>{ address: { road, suburb } }</c>), ca
/// <c>frontend/src/api/geocode.ts</c> să-l citească neschimbat: frontend-ul e referința.
/// Adresa e deja prelucrată de <c>NominatimGeocoder</c>: <c>road</c> = strada cu număr, <c>suburb</c> = zona
/// („Centru, Craiova”). Frontend-ul le pune la loc exact la fel, deci afișează aceeași adresă ca în raport.
/// </summary>
public sealed record ReverseGeocodeDto(ReverseGeocodeAddressDto Address)
{
    /// <summary>Fără adresă (nimic găsit sau Nominatim n-a răspuns): <c>address</c> gol, ca la Nominatim.</summary>
    public static ReverseGeocodeDto From(Address? address) =>
        new(new ReverseGeocodeAddressDto(address?.Street, address?.Area));
}

public sealed record ReverseGeocodeAddressDto(string? Road, string? Suburb);
