using System.Net;
using System.Text;
using DrumBun.Api.Infrastructure.Detection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Tests.Infrastructure;

/// <summary>
/// Detectorul YOLO, fără ml-service pornit: răspunsurile vin de la un handler HTTP de test. Verifică cererea
/// trimisă și că, orice ar merge prost la ml-service, rezultatul spune motivul în loc să arunce o eroare.
/// </summary>
public sealed class YoloDetectorTests
{
    private static readonly byte[] Photo = [0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3];

    /// <summary>Răspunde ce alege testul și ține minte ultima cerere (adresa și formularul).</summary>
    private sealed class FakeHandler(Func<CancellationToken, Task<HttpResponseMessage>> respond) : HttpMessageHandler
    {
        public Uri? Url { get; private set; }
        public string? Form { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Url = request.RequestUri;
            Form = await request.Content!.ReadAsStringAsync(ct);
            return await respond(ct);
        }
    }

    private sealed class FakeHttpClientFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) =>
            new(handler, disposeHandler: false) { BaseAddress = new Uri("http://ml-service.test/") };
    }

    private static FakeHandler Answer(HttpStatusCode code, string body) => new(_ => Task.FromResult(
        new HttpResponseMessage(code) { Content = new StringContent(body, Encoding.UTF8, "application/json") }));

    private static YoloDetector Create(HttpMessageHandler handler, double timeoutSeconds = 10) =>
        new(new FakeHttpClientFactory(handler), Options.Create(new DetectionOptions { TimeoutSeconds = timeoutSeconds }),
            TimeProvider.System, NullLogger<YoloDetector>.Instance);

    private static Task<DetectionResult> ScoreAsync(HttpMessageHandler handler, double timeoutSeconds = 10) =>
        Create(handler, timeoutSeconds).ScoreAsync(Photo, CancellationToken.None);

    [Fact]
    public async Task Sends_the_photo_to_score_and_reads_the_score()
    {
        var handler = Answer(HttpStatusCode.OK, """{"score":0.8312}""");

        var result = await ScoreAsync(handler);

        Assert.Equal(DetectionResult.Scored(0.8312), result);
        Assert.Equal("http://ml-service.test/score", handler.Url!.ToString());
        Assert.Contains("name=photo", handler.Form); // câmpul pe care îl așteaptă ml-service
    }

    [Fact]
    public async Task A_stopped_ml_service_gives_the_reason_instead_of_an_error()
    {
        var handler = new FakeHandler(_ => throw new HttpRequestException("Conexiune refuzată"));

        var result = await ScoreAsync(handler);

        Assert.Equal(DetectionResult.Failed("Detectorul automat nu poate fi contactat (ml-service e oprit)."), result);
    }

    [Fact]
    public async Task A_slow_ml_service_gives_up_after_the_timeout()
    {
        var handler = new FakeHandler(async ct =>
        {
            await Task.Delay(Timeout.Infinite, ct);
            return new HttpResponseMessage(HttpStatusCode.OK);
        });

        var result = await ScoreAsync(handler, timeoutSeconds: 0.2);

        Assert.Equal(DetectionResult.Failed("Detectorul automat nu a răspuns în 0,2 secunde."), result);
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError, "{}", "Detectorul automat a răspuns cu eroare (cod 500).")]
    [InlineData(HttpStatusCode.BadRequest, """{"detail":"Fișierul nu e o poză validă."}""", "Detectorul automat a răspuns cu eroare (cod 400).")]
    [InlineData(HttpStatusCode.OK, "nu e json", "Detectorul automat a trimis un răspuns greșit.")]
    [InlineData(HttpStatusCode.OK, """{"altceva":1}""", "Detectorul automat a trimis un răspuns greșit.")]
    [InlineData(HttpStatusCode.OK, """{"score":1.7}""", "Detectorul automat a trimis un răspuns greșit.")]
    public async Task A_wrong_answer_gives_the_reason(HttpStatusCode code, string body, string problem) =>
        Assert.Equal(DetectionResult.Failed(problem), await ScoreAsync(Answer(code, body)));

    [Fact]
    public async Task If_the_client_cancels_the_request_the_cancellation_goes_on()
    {
        var handler = new FakeHandler(async ct =>
        {
            await Task.Delay(Timeout.Infinite, ct);
            return new HttpResponseMessage(HttpStatusCode.OK);
        });
        using var cancel = new CancellationTokenSource(TimeSpan.FromMilliseconds(100));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => Create(handler).ScoreAsync(Photo, cancel.Token));
    }
}
