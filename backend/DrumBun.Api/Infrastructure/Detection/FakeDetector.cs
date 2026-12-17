using Microsoft.Extensions.Options;

namespace DrumBun.Api.Infrastructure.Detection;

/// <summary>
/// Detectorul folosit când nu e configurat ml-service (Detection:MlServiceUrl gol): nu se uită la poză. Ca mock-ul
/// din frontend, aprobă orice poză (scor aleator între 0,80 și 0,97), sau dă scorul fix din configurare
/// (Detection:FakeScore).
/// </summary>
public sealed class FakeDetector(IOptions<DetectionOptions> options) : IDetector
{
    public Task<DetectionResult> ScoreAsync(ReadOnlyMemory<byte> photo, CancellationToken ct) =>
        Task.FromResult(DetectionResult.Scored(options.Value.FakeScore ?? 0.8 + Random.Shared.NextDouble() * 0.17));
}
