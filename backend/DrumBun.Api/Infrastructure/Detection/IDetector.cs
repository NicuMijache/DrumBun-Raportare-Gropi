namespace DrumBun.Api.Infrastructure.Detection;

/// <summary>
/// Detectorul de gropi: cât de sigur e (0..1) că în poză e o groapă. Implementări: <see cref="YoloDetector"/>
/// (ml-service, modelul YOLO real) și <see cref="FakeDetector"/> (fără ml-service, pentru dezvoltare).
/// </summary>
public interface IDetector
{
    Task<DetectionResult> ScoreAsync(ReadOnlyMemory<byte> photo, CancellationToken ct);
}

/// <summary>
/// Rezultatul detectorului: fie un scor, fie motivul pentru care nu există scor (ml-service oprit, prea lent,
/// eroare). Fără scor, raportul merge la moderator, iar motivul se scrie în istoricul raportului.
/// </summary>
public sealed record DetectionResult(double? Score, string? Problem)
{
    public static DetectionResult Scored(double score) => new(score, null);
    public static DetectionResult Failed(string problem) => new(null, problem);
}
