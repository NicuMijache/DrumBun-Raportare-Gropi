using System.Globalization;
using DrumBun.Api.Domain;

namespace DrumBun.Api.Services;

/// <summary>Zona vizibilă a hărții: „minLng,minLat,maxLng,maxLat” (aceeași ordine ca BBox în types.ts).</summary>
public readonly record struct BoundingBox(double MinLng, double MinLat, double MaxLng, double MaxLat)
{
    /// <summary>
    /// Citește bbox-ul din query string; 400 InvalidBBox dacă nu sunt 4 numere în ordinea corectă.
    /// Valorile din afara [-180, 180] sunt acceptate (harta le trimite când e micșorată mult), ca în mock.
    /// </summary>
    public static BoundingBox Parse(string? text)
    {
        var parts = text?.Split(',');
        if (parts is not { Length: 4 }) throw Invalid();

        var n = new double[4];
        for (var i = 0; i < 4; i++)
        {
            // InvariantCulture: punct zecimal, indiferent de limba Windows-ului (în română ar fi virgulă).
            if (!double.TryParse(parts[i].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out n[i])
                || !double.IsFinite(n[i]))
                throw Invalid();
        }
        if (n[0] > n[2] || n[1] > n[3]) throw Invalid();

        return new BoundingBox(n[0], n[1], n[2], n[3]);
    }

    private static DomainException Invalid() =>
        new("InvalidBBox", 400, "Zona hărții trebuie să fie „minLng,minLat,maxLng,maxLat”.");
}
