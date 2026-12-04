namespace DrumBun.Api.Infrastructure.Detection;

/// <summary>
/// Detectorul de gropi: cât de sigur e (0..1) că în poză e o groapă. Acum e <see cref="FakeDetector"/>;
/// detectorul YOLO real (ml-service) va fi o altă clasă care implementează aceeași interfață.
/// </summary>
public interface IDetector
{
    Task<double> ScoreAsync(ReadOnlyMemory<byte> photo, CancellationToken ct);
}
