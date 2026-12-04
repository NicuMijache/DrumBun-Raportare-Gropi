using DrumBun.Api.Contracts;
using DrumBun.Api.Domain;

namespace DrumBun.Api.Services;

/// <summary>Din entitatea Report în răspunsul API, pentru un anumit utilizator.</summary>
public static class ReportMapping
{
    public static ReportDto ToDto(Report report, int confirmations, bool confirmedByMe, Viewer viewer)
    {
        var showNotes = report.ShowsNotesTo(viewer.UserId, viewer.IsModerator);
        return new ReportDto
        {
            Id = report.Id,
            Lat = report.Lat,
            Lng = report.Lng,
            Address = report.Address is { } a ? new AddressDto(a.Street, a.Area) : null,
            Description = report.Description,
            PhotoUrl = report.PhotoUrl,
            Status = report.Status,
            Confidence = report.Confidence,
            CreatedAt = report.CreatedAt,
            StatusHistory = report.StatusHistory
                .Select(h => new StatusChangeDto(h.Status, h.At, showNotes ? h.Note : null))
                .ToList(),
            Confirmations = confirmations,
            ConfirmedByMe = confirmedByMe,
            // Autorul (AuthorId) nu se trimite niciodată; frontend-ul află doar dacă raportul e al lui.
            IsMine = report.AuthorId == viewer.UserId,
        };
    }
}
