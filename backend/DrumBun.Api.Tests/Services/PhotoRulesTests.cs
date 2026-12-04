using DrumBun.Api.Domain;
using DrumBun.Api.Services;

namespace DrumBun.Api.Tests.Services;

/// <summary>Ce poze primim: JPEG / PNG / WebP după conținut (nu după nume), de cel mult 5 MB.</summary>
public sealed class PhotoRulesTests
{
    public static readonly byte[] Jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, (byte)'J', (byte)'F', (byte)'I', (byte)'F', 0x00];
    public static readonly byte[] Png = [0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];
    public static readonly byte[] WebP = Bytes("RIFF"u8.ToArray(), [0x24, 0x00, 0x00, 0x00], "WEBPVP8 "u8.ToArray());

    private static byte[] Bytes(params byte[][] parts) => parts.SelectMany(p => p).ToArray();

    [Fact]
    public void Recognizes_the_accepted_formats_by_their_signature()
    {
        Assert.Equal("jpg", PhotoRules.DetectExtension(Jpeg));
        Assert.Equal("png", PhotoRules.DetectExtension(Png));
        Assert.Equal("webp", PhotoRules.DetectExtension(WebP));
    }

    public static TheoryData<byte[]> NotAccepted => new()
    {
        Array.Empty<byte>(),
        "nu e o poza"u8.ToArray(),
        new byte[] { 0xFF, 0xD8 }, // început de JPEG, dar trunchiat
        Bytes([0x00, 0x00, 0x00, 0x18], "ftypheic"u8.ToArray()), // HEIC (poza de iPhone): frontend-ul nu-l trimite
        "GIF89a"u8.ToArray(),
        Bytes("RIFF"u8.ToArray(), [0, 0, 0, 0], "WAVE"u8.ToArray()), // RIFF, dar sunet, nu WebP
    };

    [Theory]
    [MemberData(nameof(NotAccepted))]
    public void Rejects_other_content_with_415(byte[] content)
    {
        var error = Assert.Throws<DomainException>(() => PhotoRules.DetectExtension(content));
        Assert.Equal(("UnsupportedPhotoType", 415), (error.Code, error.StatusCode));
    }

    [Theory]
    [InlineData(0, "PhotoRequired", 400)]
    [InlineData(PhotoRules.MaxBytes + 1, "PhotoTooLarge", 413)]
    public void Rejects_missing_or_too_large_photos(long length, string code, int status)
    {
        var error = Assert.Throws<DomainException>(() => PhotoRules.EnsureSize(length));
        Assert.Equal((code, status), (error.Code, error.StatusCode));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(PhotoRules.MaxBytes)] // exact 5 MB e permis
    public void Accepts_sizes_up_to_5_MB(long length) => PhotoRules.EnsureSize(length);

    [Fact]
    public void Maps_extensions_to_content_types()
    {
        Assert.Equal("image/jpeg", PhotoRules.ContentTypeOf("jpg"));
        Assert.Equal("image/png", PhotoRules.ContentTypeOf("png"));
        Assert.Equal("image/webp", PhotoRules.ContentTypeOf("webp"));
        Assert.Throws<ArgumentOutOfRangeException>(() => PhotoRules.ContentTypeOf("gif"));
    }
}
