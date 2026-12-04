namespace DrumBun.Api.Domain;

/// <summary>
/// „Am văzut-o și eu”: un utilizator confirmă groapa altcuiva. Cheia primară e perechea
/// (ReportId, UserId), deci baza de date garantează o singură confirmare de persoană.
/// </summary>
public class ReportConfirmation
{
    public Guid ReportId { get; private set; }
    public string UserId { get; private set; } = null!;
    public DateTime CreatedAt { get; private set; }

    private ReportConfirmation() { } // pentru EF Core

    internal ReportConfirmation(string userId, DateTime createdAt)
    {
        UserId = userId;
        CreatedAt = createdAt;
    }
}
