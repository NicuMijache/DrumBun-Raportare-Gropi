using DrumBun.Api.Domain;

namespace DrumBun.Api.Contracts;

// Rapoartele, exact ca în frontend/src/api/types.ts (Report, StatusChange, Address, GeoJSON).

public sealed record AddressDto(string? Street, string? Area);

/// <summary>O intrare din istoric; <see cref="Note"/> e null pentru cine nu e autorul sau moderator.</summary>
public sealed record StatusChangeDto(ReportStatus Status, DateTime At, string? Note);

/// <summary>
/// Câmpurile unui raport fără coordonate = <c>properties</c> din GeoJSON (ReportProperties în types.ts).
/// Câmpurile legate de utilizator (confirmedByMe, isMine) se calculează pentru cel care face cererea.
/// </summary>
public record ReportPropertiesDto
{
    public required Guid Id { get; init; }
    public required AddressDto? Address { get; init; }
    public required string? Description { get; init; }
    public required string PhotoUrl { get; init; }
    public required ReportStatus Status { get; init; }
    public required double? Confidence { get; init; }
    public required DateTime CreatedAt { get; init; }
    public required IReadOnlyList<StatusChangeDto> StatusHistory { get; init; }
    public required int Confirmations { get; init; }
    public required bool ConfirmedByMe { get; init; }
    public required bool IsMine { get; init; }
}

/// <summary>Raportul complet (Report în types.ts) = proprietățile + coordonatele.</summary>
public record ReportDto : ReportPropertiesDto
{
    public required double Lat { get; init; }
    public required double Lng { get; init; }
}

// ---- GeoJSON pentru GET /api/reports?bbox=... ----

/// <summary>Punct GeoJSON: <c>coordinates</c> = [longitudine, latitudine] (ordinea GeoJSON, invers față de lat/lng!).</summary>
public sealed record PointGeometryDto(double[] Coordinates)
{
    public string Type => "Point";
}

/// <summary>
/// Un raport pe hartă. <see cref="Properties"/> e declarat ca ReportPropertiesDto: serializatorul JSON scrie doar
/// câmpurile tipului declarat, deci lat/lng (care sunt deja în geometrie) nu apar în properties.
/// </summary>
public sealed record FeatureDto(PointGeometryDto Geometry, ReportPropertiesDto Properties)
{
    public string Type => "Feature";
}

public sealed record FeatureCollectionDto(IReadOnlyList<FeatureDto> Features)
{
    public string Type => "FeatureCollection";

    public static FeatureCollectionDto From(IEnumerable<ReportDto> reports) => new(
        reports.Select(r => new FeatureDto(new PointGeometryDto([r.Lng, r.Lat]), r)).ToList());
}

/// <summary>Răspunsul la confirmare / retragere (ConfirmationState în types.ts).</summary>
public sealed record ConfirmationStateDto(int Confirmations, bool ConfirmedByMe);
