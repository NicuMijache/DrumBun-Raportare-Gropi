namespace DrumBun.Api.Infrastructure.Storage;

/// <summary>
/// Unde stau pozele rapoartelor. Serviciile știu doar de această interfață, nu de disc: stocarea se poate
/// muta (ex. într-un serviciu de fișiere din cloud) scriind o altă implementare, fără alte schimbări.
/// </summary>
public interface IPhotoStorage
{
    /// <summary>Salvează poza sub un nume nou, unic; întoarce adresa ei publică (ex. „/api/photos/{guid}.jpg”).</summary>
    Task<string> SaveAsync(ReadOnlyMemory<byte> content, string extension, CancellationToken ct);

    /// <summary>Poza cu numele dat, pentru citire; null dacă numele nu e valid sau poza nu există.</summary>
    PhotoFile? Open(string fileName);

    /// <summary>Șterge poza de la adresa publică dată; o adresă care nu e a noastră (ex. pozele demo) se ignoră.</summary>
    Task DeleteAsync(string photoUrl, CancellationToken ct);
}

/// <summary>O poză deschisă pentru citire și tipul ei (ex. „image/jpeg”).</summary>
public sealed record PhotoFile(Stream Content, string ContentType);
