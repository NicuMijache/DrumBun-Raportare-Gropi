using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Detection;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Tests.Infrastructure;

/// <summary>Decizia automată după scor (pragurile din mock) și detectorul fals.</summary>
public sealed class DetectionTests
{
    [Theory]
    [InlineData(1.0, ReportStatus.Verified)]
    [InlineData(0.75, ReportStatus.Verified)] // pragul de aprobare e inclus (≥)
    [InlineData(0.7499, ReportStatus.Pending)]
    [InlineData(0.40, ReportStatus.Pending)] // pragul de respingere: sub 0,40, deci 0,40 merge la moderator
    [InlineData(0.3999, ReportStatus.Rejected)]
    [InlineData(0.0, ReportStatus.Rejected)]
    public void Decides_like_the_mock(double confidence, ReportStatus expected) =>
        Assert.Equal(expected, new DetectionOptions().Decide(confidence));

    [Theory]
    [InlineData(0.75, 0.40, null, true)]
    [InlineData(0.5, 0.5, 0.0, true)]
    [InlineData(0.40, 0.75, null, false)] // inversate
    [InlineData(1.2, 0.40, null, false)]
    [InlineData(0.75, -0.1, null, false)]
    [InlineData(0.75, 0.40, 1.5, false)]
    public void Validates_thresholds(double approveAt, double rejectBelow, double? fakeScore, bool valid) =>
        Assert.Equal(valid, new DetectionOptions { ApproveAt = approveAt, RejectBelow = rejectBelow, FakeScore = fakeScore }.IsValid());

    [Fact]
    public async Task Fake_detector_approves_any_photo_like_the_mock()
    {
        var detector = new FakeDetector(Options.Create(new DetectionOptions()));
        for (var i = 0; i < 100; i++)
        {
            var score = await detector.ScoreAsync(ReadOnlyMemory<byte>.Empty, CancellationToken.None);
            Assert.InRange(score, 0.8, 0.97);
        }
    }

    [Fact]
    public async Task Fake_detector_uses_the_fixed_score_when_configured()
    {
        var detector = new FakeDetector(Options.Create(new DetectionOptions { FakeScore = 0.5 }));
        Assert.Equal(0.5, await detector.ScoreAsync(ReadOnlyMemory<byte>.Empty, CancellationToken.None));
    }
}
