using DrumBun.Api.Domain;

namespace DrumBun.Api.Services;

/// <summary>
/// Ce poze primim: JPEG, PNG sau WebP, de cel mult 5 MB. Frontend-ul trimite deja JPEG de max. 1600 px,
/// dar serverul nu are încredere în client, deci verifică din nou.
/// </summary>
public static class PhotoRules
{
    public const long MaxBytes = 5 * 1024 * 1024;

    /// <summary>Poza lipsește sau e goală → 400 PhotoRequired; peste 5 MB → 413 PhotoTooLarge.</summary>
    public static void EnsureSize(long length)
    {
        if (length <= 0) throw new DomainException("PhotoRequired", 400, "Poza lipsește.");
        if (length > MaxBytes) throw new DomainException("PhotoTooLarge", 413, "Poza are maximum 5 MB.");
    }

    /// <summary>
    /// Extensia fișierului („jpg”, „png”, „webp”), după primii octeți ai conținutului (semnătura formatului),
    /// nu după numele sau tipul declarat de client, care pot minți. Alt format → 415 UnsupportedPhotoType.
    /// </summary>
    public static string DetectExtension(ReadOnlySpan<byte> content)
    {
        if (content.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF])) return "jpg";
        if (content.StartsWith((ReadOnlySpan<byte>)[0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A])) return "png";
        if (content.Length >= 12 && content.StartsWith("RIFF"u8) && content.Slice(8, 4).SequenceEqual("WEBP"u8)) return "webp";
        throw new DomainException("UnsupportedPhotoType", 415, "Poza trebuie să fie JPEG, PNG sau WebP.");
    }

    /// <summary>Tipul MIME pentru extensiile acceptate (folosit când servim poza).</summary>
    public static string ContentTypeOf(string extension) => extension switch
    {
        "jpg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        _ => throw new ArgumentOutOfRangeException(nameof(extension), extension, "Extensie necunoscută."),
    };
}
