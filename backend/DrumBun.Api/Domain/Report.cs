using NetTopologySuite.Geometries;

namespace DrumBun.Api.Domain;

/// <summary>Adresa aproximativă a gropii, aflată din coordonate la creare (geocodare inversă).</summary>
public sealed record Address(string? Street, string? Area);

/// <summary>
/// Raportul unei gropi. Își păzește singur regulile: câmpurile se schimbă doar prin metode
/// (setteri privați), iar orice schimbare de status trece prin <see cref="ChangeStatus"/>.
/// </summary>
public class Report
{
    public const int MaxDescriptionLength = 500;
    public const int MaxNoteLength = 300;

    /// <summary>Lungimea maximă a străzii și a zonei (coloanele din bază); textul mai lung venit din geocodare se taie.</summary>
    public const int MaxAddressLength = 200;

    /// <summary>Sistemul de coordonate GPS (WGS 84), folosit de hărți și de GeoJSON.</summary>
    public const int Srid = 4326;

    private readonly List<ReportStatusChange> _statusHistory = [];
    private readonly List<ReportConfirmation> _confirmations = [];

    public Guid Id { get; private set; }

    /// <summary>Cine a creat raportul. Nu se trimite niciodată în API (frontend-ul primește doar isMine).</summary>
    public string AuthorId { get; private set; } = null!;

    /// <summary>Punctul pe hartă (PostGIS geography). Atenție: X = longitudine, Y = latitudine.</summary>
    public Point Location { get; private set; } = null!;

    public string? AddressStreet { get; private set; }
    public string? AddressArea { get; private set; }
    public string? Description { get; private set; }

    /// <summary>Adresa publică a pozei, ex. „/api/photos/{guid}.jpg”.</summary>
    public string PhotoUrl { get; private set; } = null!;

    public ReportStatus Status { get; private set; }

    /// <summary>Cât de sigur e detectorul că în poză e o groapă (0..1); null = fără scor.</summary>
    public double? Confidence { get; private set; }

    public DateTime CreatedAt { get; private set; }

    public double Lat => Location.Y;
    public double Lng => Location.X;

    /// <summary>null dacă geocodarea n-a reușit (ambele părți lipsesc).</summary>
    public Address? Address =>
        AddressStreet is null && AddressArea is null ? null : new Address(AddressStreet, AddressArea);

    /// <summary>Istoricul statusurilor, în ordinea în care s-au petrecut.</summary>
    public IReadOnlyList<ReportStatusChange> StatusHistory =>
        _statusHistory.OrderBy(h => h.At).ThenBy(h => h.Id).ToList();

    public IReadOnlyCollection<ReportConfirmation> Confirmations => _confirmations;

    private Report() { } // pentru EF Core

    /// <summary>
    /// Un raport nou. Pornește mereu „în verificare”; dacă detectorul a decis deja (aprobat sau respins),
    /// a doua intrare din istoric e decizia lui, la același moment (ca în mock).
    /// </summary>
    /// <param name="note">Nota automată a primei intrări (ex. de ce detectorul n-a dat scor); null = fără notă.</param>
    public static Report Create(
        string authorId, double lat, double lng, string? description, string photoUrl,
        double? confidence, ReportStatus initialStatus, Address? address, DateTime now, string? note = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(authorId);
        ArgumentException.ThrowIfNullOrWhiteSpace(photoUrl);
        EnsureUtc(now);
        if (initialStatus is not (ReportStatus.Pending or ReportStatus.Verified or ReportStatus.Rejected))
            throw new ArgumentException("Un raport nou poate fi doar în verificare, verificat sau respins.", nameof(initialStatus));
        if (confidence is { } c && (double.IsNaN(c) || c < 0 || c > 1))
            throw new ArgumentOutOfRangeException(nameof(confidence), "Scorul detectorului trebuie să fie între 0 și 1.");
        if (!GeoPoint.IsValid(lat, lng)) throw GeoPoint.Invalid();
        description = NormalizeDescription(description);

        var report = new Report
        {
            Id = Guid.NewGuid(),
            AuthorId = authorId,
            Location = new Point(lng, lat) { SRID = Srid },
            AddressStreet = Truncate(address?.Street, MaxAddressLength),
            AddressArea = Truncate(address?.Area, MaxAddressLength),
            Description = description,
            PhotoUrl = photoUrl,
            Status = initialStatus,
            Confidence = confidence,
            CreatedAt = now,
        };
        report._statusHistory.Add(new ReportStatusChange(ReportStatus.Pending, now, note, changedById: null));
        if (initialStatus != ReportStatus.Pending)
            report._statusHistory.Add(new ReportStatusChange(initialStatus, now, note: null, changedById: null));
        return report;
    }

    /// <summary>
    /// Descrierea fără spațiile de la capete; goală înseamnă „fără descriere” (null).
    /// Peste 500 de caractere → 400 DescriptionTooLong.
    /// </summary>
    public static string? NormalizeDescription(string? description)
    {
        description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        if (description?.Length > MaxDescriptionLength)
            throw new DomainException("DescriptionTooLong", 400, $"Descrierea are maximum {MaxDescriptionLength} de caractere.");
        return description;
    }

    /// <summary>
    /// Schimbă statusul, doar pe trecerile permise (altfel 409 InvalidTransition), și adaugă intrarea
    /// în istoric. Nota se curăță de spații; goală înseamnă „fără notă”.
    /// </summary>
    /// <param name="changedById">Moderatorul; null = o decizie automată.</param>
    public void ChangeStatus(ReportStatus newStatus, string? note, string? changedById, DateTime now)
    {
        EnsureUtc(now);
        if (!ReportStatusRules.CanChange(Status, newStatus))
            throw new DomainException("InvalidTransition", 409, "Schimbarea de status nu este permisă.");

        note = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (note?.Length > MaxNoteLength)
            throw new DomainException("NoteTooLong", 400, $"Nota are maximum {MaxNoteLength} de caractere.");

        Status = newStatus;
        _statusHistory.Add(new ReportStatusChange(newStatus, now, note, changedById));
    }

    /// <summary>Un raport respins îl văd doar autorul și moderatorii; pentru ceilalți „nu există” (404).</summary>
    public bool IsVisibleTo(string userId, bool isModerator) =>
        Status != ReportStatus.Rejected || AuthorId == userId || isModerator;

    /// <summary>Nota moderatorului din istoric o văd doar autorul raportului și moderatorii.</summary>
    public bool ShowsNotesTo(string userId, bool isModerator) => AuthorId == userId || isModerator;

    /// <summary>
    /// „Am văzut-o și eu.” Autorul nu își confirmă propria groapă (403 OwnReport) și se confirmă doar
    /// gropile active (409 StatusNotConfirmable). A doua confirmare a aceleiași persoane nu schimbă nimic.
    /// </summary>
    public void Confirm(string userId, DateTime now)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(userId);
        EnsureUtc(now);
        if (userId == AuthorId)
            throw new DomainException("OwnReport", 403, "Nu îți poți confirma propria groapă.");
        if (!ReportStatusRules.Confirmable.Contains(Status))
            throw new DomainException("StatusNotConfirmable", 409, "Groapa nu mai poate fi confirmată.");
        if (_confirmations.Any(c => c.UserId == userId)) return;

        _confirmations.Add(new ReportConfirmation(userId, now));
    }

    /// <summary>
    /// Retragerea confirmării. Merge oricând (și după ce groapa a fost reparată); dacă persoana n-a confirmat,
    /// nu se schimbă nimic (cererea e idempotentă: repetată, are același rezultat).
    /// </summary>
    public void Unconfirm(string userId)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(userId);
        _confirmations.RemoveAll(c => c.UserId == userId);
    }

    private static string? Truncate(string? text, int maxLength) =>
        text is { Length: var n } && n > maxLength ? text[..maxLength] : text;

    // PostgreSQL (timestamptz) cere ore UTC; o oră locală ar fi salvată greșit.
    private static void EnsureUtc(DateTime time)
    {
        if (time.Kind != DateTimeKind.Utc)
            throw new ArgumentException("Momentul trebuie să fie în UTC (TimeProvider.GetUtcNow()).", nameof(time));
    }
}
