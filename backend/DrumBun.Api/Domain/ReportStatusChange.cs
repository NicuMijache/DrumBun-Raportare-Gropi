namespace DrumBun.Api.Domain;

/// <summary>O intrare din istoricul unui raport: statusul nou, când și (opțional) nota moderatorului.</summary>
public class ReportStatusChange
{
    /// <summary>Cheie tehnică; păstrează și ordinea intrărilor cu aceeași oră.</summary>
    public long Id { get; private set; }
    public Guid ReportId { get; private set; }
    public ReportStatus Status { get; private set; }
    public DateTime At { get; private set; }

    /// <summary>Nota moderatorului (max. 300 de caractere). O văd doar autorul raportului și moderatorii.</summary>
    public string? Note { get; private set; }

    /// <summary>Moderatorul care a schimbat statusul; null = decizia automată a detectorului. Nu se trimite în API.</summary>
    public string? ChangedById { get; private set; }

    private ReportStatusChange() { } // pentru EF Core

    internal ReportStatusChange(ReportStatus status, DateTime at, string? note, string? changedById)
    {
        Status = status;
        At = at;
        Note = note;
        ChangedById = changedById;
    }
}
