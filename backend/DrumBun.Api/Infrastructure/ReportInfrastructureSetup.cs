using DrumBun.Api.Infrastructure.Detection;
using DrumBun.Api.Infrastructure.Geocoding;
using DrumBun.Api.Infrastructure.Storage;
using Microsoft.Extensions.Options;

namespace DrumBun.Api.Infrastructure;

/// <summary>
/// Legătura cu lumea din afara bazei de date, folosită la crearea raportului: discul (pozele), detectorul și
/// Nominatim. Aici se alege implementarea fiecărei interfețe; restul aplicației vede doar interfețele.
/// </summary>
public static class ReportInfrastructureSetup
{
    public static IServiceCollection AddReportInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        // Pozele: pe disc, în folderul din „Photos:Folder”.
        services.AddOptions<PhotoStorageOptions>().Bind(config.GetSection(PhotoStorageOptions.Section));
        services.AddSingleton<IPhotoStorage, LocalPhotoStorage>();

        // Detectorul: YOLO prin ml-service dacă Detection:MlServiceUrl e completat, altfel cel fals. Setările se
        // verifică la pornire (o greșeală în appsettings oprește aplicația).
        services.AddOptions<DetectionOptions>().Bind(config.GetSection(DetectionOptions.Section))
            .Validate(o => o.IsValid(),
                "Detection: pragurile între 0 și 1 (RejectBelow ≤ ApproveAt), TimeoutSeconds > 0, MlServiceUrl o adresă validă.")
            .ValidateOnStart();
        var detection = config.GetSection(DetectionOptions.Section).Get<DetectionOptions>() ?? new DetectionOptions();
        if (detection.UsesMlService)
        {
            services.AddHttpClient(YoloDetector.HttpClientName, (sp, client) =>
            {
                var options = sp.GetRequiredService<IOptions<DetectionOptions>>().Value;
                client.BaseAddress = new Uri(options.MlServiceUrl!.TrimEnd('/') + "/");
            });
            services.AddSingleton<IDetector, YoloDetector>();
        }
        else
        {
            services.AddSingleton<IDetector, FakeDetector>();
        }

        // Geocodarea: Nominatim, învelit în cache (decorator). Singleton: limita de o cerere pe secundă și
        // cache-ul sunt comune pentru toate cererile serverului.
        services.AddOptions<GeocodingOptions>().Bind(config.GetSection(GeocodingOptions.Section))
            .Validate(o => o.IsValid(), "Geocoding: BaseUrl, UserAgent și TimeoutSeconds trebuie completate.")
            .ValidateOnStart();
        services.AddHttpClient(NominatimGeocoder.HttpClientName, (sp, client) =>
        {
            var options = sp.GetRequiredService<IOptions<GeocodingOptions>>().Value;
            client.BaseAddress = new Uri(options.BaseUrl.TrimEnd('/') + "/");
            client.DefaultRequestHeaders.UserAgent.ParseAdd(options.UserAgent);
        });
        services.AddSingleton<NominatimGeocoder>();
        services.AddSingleton<IGeocoder>(sp => new CachedGeocoder(sp.GetRequiredService<NominatimGeocoder>()));

        return services;
    }
}
