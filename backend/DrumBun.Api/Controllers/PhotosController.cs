using DrumBun.Api.Infrastructure.Storage;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DrumBun.Api.Controllers;

/// <summary>
/// Pozele rapoartelor, la /api/photos/{nume} (sub /api, ca să treacă prin proxy-ul Vite). Ca restul aplicației,
/// cer login: browserul trimite singur cookie-ul și pentru &lt;img&gt;.
/// </summary>
[ApiController]
[Route("api/photos")]
[Authorize]
public sealed class PhotosController(IPhotoStorage photos) : ControllerBase
{
    /// <summary>GET /api/photos/{guid}.jpg → poza; 404 dacă numele nu e valid sau poza nu există.</summary>
    [HttpGet("{fileName}")]
    public IActionResult Get(string fileName)
    {
        if (photos.Open(fileName) is not { } photo) return NotFound();
        // O poză nu se schimbă niciodată (numele e unic), deci browserul o poate păstra 30 de zile;
        // „private” = doar browserul utilizatorului, nu și serverele intermediare.
        Response.Headers.CacheControl = "private, max-age=2592000, immutable";
        return File(photo.Content, photo.ContentType); // File(...) închide fișierul după trimitere
    }
}
