using DrumBun.Api.Contracts;
using DrumBun.Api.Data;
using DrumBun.Api.Domain;
using DrumBun.Api.Infrastructure.Detection;
using DrumBun.Api.Infrastructure.Geocoding;
using DrumBun.Api.Infrastructure.Storage;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Services;

/// <summary>Datele unui raport nou, așa cum au venit de la client (încă nevalidate).</summary>
public sealed record NewReport(ReadOnlyMemory<byte> Photo, double? Lat, double? Lng, string? Description);

/// <summary>
/// Crearea unui raport: validează datele, cere scorul detectorului, decide statusul după praguri, află adresa,
/// salvează poza și raportul. Depinde doar de interfețe (IDetector, IGeocoder, IPhotoStorage), primite prin
/// constructor, deci fiecare parte se poate înlocui (ex. detectorul YOLO real) fără să schimbăm clasa.
/// </summary>
public sealed class ReportService(
    AppDbContext db, IDetector detector, IGeocoder geocoder, IPhotoStorage photos,
    IOptions<DetectionOptions> detection, TimeProvider time)
{
    public async Task<ReportDto> CreateAsync(NewReport input, Viewer viewer, CancellationToken ct)
    {
        // 1. Întâi verificările ieftine: datele greșite nu ajung la detector, la Nominatim sau pe disc.
        PhotoRules.EnsureSize(input.Photo.Length);
        var extension = PhotoRules.DetectExtension(input.Photo.Span);
        var point = GeoPoint.From(input.Lat, input.Lng);
        var description = Report.NormalizeDescription(input.Description);

        // 2. Decizia automată după scorul detectorului (pragurile din configurare). Fără scor (ml-service oprit,
        //    prea lent sau cu eroare): raportul merge la moderator, iar motivul se scrie în istoric.
        var result = await detector.ScoreAsync(input.Photo, ct);
        var status = detection.Value.Decide(result.Score);
        var note = result.Problem is null ? null : $"{result.Problem} Raportul a fost trimis la moderator fără scor.";

        // 3. Adresa, o singură dată, la creare (null dacă geocodarea n-a reușit: raportul se creează oricum).
        var address = await geocoder.ReverseAsync(point.Lat, point.Lng, ct);

        // 4. Poza pe disc, apoi raportul în bază. Dacă salvarea în bază eșuează, ștergem poza: fără fișiere orfane.
        var photoUrl = await photos.SaveAsync(input.Photo, extension, ct);
        try
        {
            var report = Report.Create(viewer.UserId, point.Lat, point.Lng, description, photoUrl,
                result.Score, status, address, time.UtcNowToTheMillisecond(), note);
            db.Reports.Add(report);
            await db.SaveChangesAsync(ct);
            return ReportMapping.ToDto(report, confirmations: 0, confirmedByMe: false, viewer);
        }
        catch
        {
            await photos.DeleteAsync(photoUrl, CancellationToken.None);
            throw;
        }
    }
}
