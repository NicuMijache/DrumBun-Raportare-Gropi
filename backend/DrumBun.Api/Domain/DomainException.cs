namespace DrumBun.Api.Domain;

/// <summary>
/// O regulă de business încălcată (ex. „autorul nu își confirmă propria groapă”).
/// Poartă codul de eroare din contract (cheia din ValidationProblem, pe care o traduce frontend-ul)
/// și statusul HTTP; un singur loc din API le transformă în răspuns, fără try/catch în controllere.
/// </summary>
public sealed class DomainException(string code, int statusCode, string message) : Exception(message)
{
    /// <summary>Codul din contract, ex. „OwnReport”, „InvalidTransition”.</summary>
    public string Code { get; } = code;

    /// <summary>Statusul HTTP, ex. 403, 409.</summary>
    public int StatusCode { get; } = statusCode;
}
