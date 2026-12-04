using DrumBun.Api.Domain;
using Microsoft.AspNetCore.Diagnostics;

namespace DrumBun.Api.Infrastructure;

/// <summary>
/// Locul unic în care o regulă de business încălcată (DomainException) devine răspuns HTTP:
/// ValidationProblem cu codul din contract ca cheie, ex. 403 { "errors": { "OwnReport": ["..."] } }.
/// Așa, controllerele și serviciile nu au nevoie de try/catch.
/// </summary>
public sealed class DomainExceptionHandler : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken ct)
    {
        if (exception is not DomainException error) return false; // altă eroare: 500, tratată implicit

        await Results.ValidationProblem(
                new Dictionary<string, string[]> { [error.Code] = [error.Message] },
                statusCode: error.StatusCode)
            .ExecuteAsync(http);
        return true;
    }
}
