using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Infrastructure.Detection;

/// <summary>
/// Detectorul real: trimite poza la ml-service (Python, modelul YOLO v2) și primește scorul de groapă.
/// Dacă ml-service e oprit, răspunde prea încet sau greșit, raportul nu se pierde: rezultatul spune motivul,
/// iar raportul merge la moderator fără scor (decizia autorului, 2026-12-17).
/// </summary>
public sealed class YoloDetector(
    IHttpClientFactory httpClients, IOptions<DetectionOptions> options, TimeProvider time, ILogger<YoloDetector> log)
    : IDetector
{
    public const string HttpClientName = "ml-service";

    public async Task<DetectionResult> ScoreAsync(ReadOnlyMemory<byte> photo, CancellationToken ct)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(options.Value.TimeoutSeconds), time);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, timeout.Token);
        try
        {
            // Formular cu câmpul „photo”, ca la POST /score din ml-service (vezi ml-service/README.md).
            using var form = new MultipartFormDataContent();
            var file = new ReadOnlyMemoryContent(photo);
            file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            form.Add(file, "photo", "photo");

            using var response = await httpClients.CreateClient(HttpClientName).PostAsync("score", form, linked.Token);
            if (!response.IsSuccessStatusCode)
                return Fail($"Detectorul automat a răspuns cu eroare (cod {(int)response.StatusCode}).");

            var body = await response.Content.ReadFromJsonAsync<ScoreResponse>(linked.Token);
            return body?.Score is { } score && score is >= 0 and <= 1
                ? DetectionResult.Scored(score)
                : Fail("Detectorul automat a trimis un răspuns greșit.");
        }
        catch (OperationCanceledException e) when (!ct.IsCancellationRequested)
        {
            // Secundele scrise românește (0,5), indiferent de limba sistemului: nota o citesc oameni.
            var seconds = options.Value.TimeoutSeconds.ToString("0.#", CultureInfo.GetCultureInfo("ro-RO"));
            return Fail($"Detectorul automat nu a răspuns în {seconds} secunde.", e);
        }
        catch (HttpRequestException e)
        {
            return Fail("Detectorul automat nu poate fi contactat (ml-service e oprit).", e);
        }
        catch (JsonException e)
        {
            return Fail("Detectorul automat a trimis un răspuns greșit.", e);
        }
        // Dacă însă clientul și-a anulat cererea, excepția merge mai departe (ca la geocodare).
    }

    private DetectionResult Fail(string problem, Exception? e = null)
    {
        log.LogWarning(e, "ml-service: {Problem} Raportul merge la moderator, fără scor.", problem);
        return DetectionResult.Failed(problem);
    }

    private sealed record ScoreResponse(double? Score);
}
