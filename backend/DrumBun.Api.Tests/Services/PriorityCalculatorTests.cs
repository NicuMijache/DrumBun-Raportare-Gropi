using DrumBun.Api.Services;

namespace DrumBun.Api.Tests.Services;

/// <summary>Aceleași cazuri ca frontend/src/lib/priority.test.ts: serverul și frontend-ul dau același număr.</summary>
public sealed class PriorityCalculatorTests
{
    [Theory]
    [InlineData(1.0, 20, 100)]
    [InlineData(0.0, 0, 0)]
    [InlineData(0.62, 20, 81)] // 31 + 50 (exemplul din Dashboard)
    [InlineData(0.99, 12, 80)] // 49,5 + 30 = 79,5 → 80 (rotunjit în sus, ca în JavaScript)
    public void CombinesConfidenceAndConfirmations_50PointsEach(double confidence, int confirmations, int expected) =>
        Assert.Equal(expected, PriorityCalculator.Calculate(confidence, confirmations));

    [Fact]
    public void CapsConfirmationsAt20()
    {
        Assert.Equal(20, PriorityCalculator.MaxConfirmations);
        Assert.Equal(PriorityCalculator.Calculate(0.5, 20), PriorityCalculator.Calculate(0.5, 500));
    }

    [Fact]
    public void MissingScore_CountsAsZeroConfidence() =>
        Assert.Equal(25, PriorityCalculator.Calculate(null, 10));

    [Theory]
    [InlineData(1.7, 40, 100)]
    [InlineData(-0.3, -5, 0)]
    public void StaysBetween0And100_EvenWithWrongValues(double confidence, int confirmations, int expected) =>
        Assert.Equal(expected, PriorityCalculator.Calculate(confidence, confirmations));

    [Fact]
    public void ManyConfirmations_CanOutrankAConfidentButIgnoredReport() =>
        Assert.True(PriorityCalculator.Calculate(0.62, 20) > PriorityCalculator.Calculate(0.99, 12));

    [Fact]
    public void HalfPoints_RoundUp_NotToEven()
    {
        // 50 × 0,05 = 2,5 → 3 (Math.Round implicit ar da 2, „la par”)
        Assert.Equal(3, PriorityCalculator.Calculate(0.05, 0));
        // 50 × 0,25 + 50 × 1/20 = 12,5 + 2,5 = 15 (fără zecimale)
        Assert.Equal(15, PriorityCalculator.Calculate(0.25, 1));
    }
}
