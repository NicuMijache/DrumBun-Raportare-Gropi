using System.Text.Json;
using Microsoft.AspNetCore.Http;

namespace DrumBun.Api.Infrastructure;

/// <summary>
/// Scrie o eroare în forma pe care o citește frontend-ul (ValidationProblem): <c>{ "errors": { "Cod": ["mesaj"] } }</c>.
/// Un singur loc pentru toate erorile cu cod (regulile de business și „nu ești moderator”). Tipul e scris explicit
/// (HttpValidationProblemDetails), ca dicționarul „errors” să nu se piardă la serializare.
/// </summary>
public static class ApiProblem
{
    public static Task WriteAsync(HttpContext http, int statusCode, string code, string message)
    {
        var problem = new HttpValidationProblemDetails(new Dictionary<string, string[]> { [code] = [message] })
        {
            Status = statusCode,
        };
        http.Response.StatusCode = statusCode;
        return http.Response.WriteAsJsonAsync(problem, (JsonSerializerOptions?)null, "application/problem+json",
            http.RequestAborted);
    }
}
