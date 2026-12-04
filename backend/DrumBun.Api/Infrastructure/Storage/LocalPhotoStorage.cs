using System.Text.RegularExpressions;
using DrumBun.Api.Services;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Infrastructure.Storage;

/// <summary>Setările stocării: folderul pozelor (relativ la folderul proiectului sau absolut).</summary>
public sealed class PhotoStorageOptions
{
    public const string Section = "Photos";

    public string Folder { get; set; } = "photos";
}

/// <summary>
/// Pozele pe discul serverului, în folderul din configurare (implicit DrumBun.Api/photos/, ignorat de Git).
/// Numele fișierului e un GUID nou, deci nu se ghicește și nu se suprascrie nimic.
/// </summary>
public sealed partial class LocalPhotoStorage : IPhotoStorage
{
    public const string PublicPrefix = "/api/photos/";

    private readonly string _folder;

    public LocalPhotoStorage(IOptions<PhotoStorageOptions> options, IWebHostEnvironment env)
    {
        _folder = Path.Combine(env.ContentRootPath, options.Value.Folder);
        Directory.CreateDirectory(_folder);
    }

    public async Task<string> SaveAsync(ReadOnlyMemory<byte> content, string extension, CancellationToken ct)
    {
        PhotoRules.ContentTypeOf(extension); // doar extensiile acceptate
        var fileName = $"{Guid.NewGuid():N}.{extension}";
        await File.WriteAllBytesAsync(Path.Combine(_folder, fileName), content, ct);
        return PublicPrefix + fileName;
    }

    public PhotoFile? Open(string fileName)
    {
        // Doar nume generate de noi („32 de cifre hexa + extensie”): un nume ca „../appsettings.json”
        // nu poate ieși din folderul pozelor.
        if (!ValidName().IsMatch(fileName)) return null;
        var path = Path.Combine(_folder, fileName);
        if (!File.Exists(path)) return null;
        return new PhotoFile(File.OpenRead(path), PhotoRules.ContentTypeOf(Path.GetExtension(fileName)[1..]));
    }

    public Task DeleteAsync(string photoUrl, CancellationToken ct)
    {
        if (photoUrl.StartsWith(PublicPrefix, StringComparison.Ordinal))
        {
            var fileName = photoUrl[PublicPrefix.Length..];
            if (ValidName().IsMatch(fileName)) File.Delete(Path.Combine(_folder, fileName)); // nu aruncă dacă lipsește
        }
        return Task.CompletedTask;
    }

    // \z = sfârșitul exact al textului ($ ar accepta și un „\n” la final).
    [GeneratedRegex(@"^[0-9a-f]{32}\.(jpg|png|webp)\z")]
    private static partial Regex ValidName();
}
