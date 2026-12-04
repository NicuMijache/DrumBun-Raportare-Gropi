using System.Globalization;
using DrumBun.Api.Contracts;
using DrumBun.Api.Domain;

namespace DrumBun.Api.Tests.Domain;

/// <summary>Datele unui raport nou: coordonatele, descrierea și adresa venită din geocodare.</summary>
public sealed class ReportInputTests
{
    [Theory]
    [InlineData(44.3191, 23.7965)]
    [InlineData(-90.0, -180.0)]
    [InlineData(90.0, 180.0)]
    public void Accepts_valid_coordinates(double lat, double lng) =>
        Assert.Equal(new GeoPoint(lat, lng), GeoPoint.From(lat, lng));

    [Theory]
    [InlineData(null, 23.7965)]
    [InlineData(44.3191, null)]
    [InlineData(90.0001, 23.7965)]
    [InlineData(44.3191, -180.0001)]
    [InlineData(double.NaN, 23.7965)]
    [InlineData(44.3191, double.PositiveInfinity)]
    public void Rejects_invalid_coordinates(double? lat, double? lng)
    {
        var error = Assert.Throws<DomainException>(() => GeoPoint.From(lat, lng));
        Assert.Equal(("InvalidCoordinates", 400), (error.Code, error.StatusCode));
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("   ", null)]
    [InlineData("  groapă adâncă  ", "groapă adâncă")]
    public void Normalizes_the_description(string? input, string? expected) =>
        Assert.Equal(expected, Report.NormalizeDescription(input));

    [Fact]
    public void Description_limit_is_500_characters_after_trimming()
    {
        Assert.Equal(500, Report.NormalizeDescription(" " + new string('a', 500) + " ")!.Length);
        var error = Assert.Throws<DomainException>(() => Report.NormalizeDescription(new string('a', 501)));
        Assert.Equal(("DescriptionTooLong", 400), (error.Code, error.StatusCode));
    }

    [Fact]
    public void A_too_long_address_from_the_geocoder_is_cut_to_the_column_size()
    {
        var longText = new string('x', Report.MaxAddressLength + 50);
        var report = Report.Create("autor", 44.3191, 23.7965, null, "/api/photos/a.jpg", 0.9, ReportStatus.Verified,
            new Address(longText, "Craiova"), DateTime.UtcNow);

        Assert.Equal(Report.MaxAddressLength, report.AddressStreet!.Length);
        Assert.Equal("Craiova", report.AddressArea);
    }

    [Theory]
    [InlineData("44.3191", 44.3191)]
    [InlineData("-23.5", -23.5)]
    [InlineData("44", 44.0)]
    [InlineData("44,3191", null)] // virgula nu e separator zecimal în contract
    [InlineData("abc", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Form_coordinates_use_the_decimal_point_whatever_the_system_language(string? text, double? expected)
    {
        var previous = CultureInfo.CurrentCulture;
        CultureInfo.CurrentCulture = new CultureInfo("ro-RO"); // aici „44.3191” s-ar citi 443191
        try
        {
            Assert.Equal(expected, CreateReportForm.ParseCoordinate(text));
        }
        finally
        {
            CultureInfo.CurrentCulture = previous;
        }
    }
}
