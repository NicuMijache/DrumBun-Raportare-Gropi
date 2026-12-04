namespace DrumBun.Api.Domain;

/// <summary>Un punct GPS valid (WGS 84): latitudine între -90 și 90, longitudine între -180 și 180.</summary>
public readonly record struct GeoPoint(double Lat, double Lng)
{
    public static bool IsValid(double lat, double lng) =>
        double.IsFinite(lat) && double.IsFinite(lng) && lat is >= -90 and <= 90 && lng is >= -180 and <= 180;

    /// <summary>Punctul din valorile primite de la client; lipsă sau în afara limitelor → 400 InvalidCoordinates.</summary>
    public static GeoPoint From(double? lat, double? lng) =>
        lat is { } la && lng is { } ln && IsValid(la, ln) ? new GeoPoint(la, ln) : throw Invalid();

    public static DomainException Invalid() => new("InvalidCoordinates", 400, "Coordonatele nu sunt valide.");
}
