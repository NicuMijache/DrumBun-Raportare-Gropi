using System.Globalization;

namespace DrumBun.Api.Contracts;

/// <summary>
/// Cererea multipart de la POST /api/reports, exact cum o trimite frontend-ul (http.ts → createReport):
/// <c>photo</c>, <c>lat</c>, <c>lng</c>, <c>description</c> (opțional).
/// </summary>
public sealed class CreateReportForm
{
    public IFormFile? Photo { get; set; }

    // Coordonatele se primesc ca text și se citesc cu punct zecimal (InvariantCulture). Dacă le-am lăsa pe seama
    // ASP.NET Core, câmpurile de formular s-ar citi după limba sistemului: pe un Windows în română, „44.31” ar
    // deveni 4431 (punctul e acolo separator de mii).
    public string? Lat { get; set; }
    public string? Lng { get; set; }

    public string? Description { get; set; }

    /// <summary>Numărul din text, sau null dacă lipsește ori nu e un număr (→ 400 InvalidCoordinates).</summary>
    public static double? ParseCoordinate(string? text) =>
        double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) ? value : null;
}
