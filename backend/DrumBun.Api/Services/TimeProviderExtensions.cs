namespace DrumBun.Api.Services;

public static class TimeProviderExtensions
{
    /// <summary>
    /// Momentul de acum, în UTC, tăiat la milisecunde (ca Date din JavaScript). Fără tăiere, răspunsul imediat
    /// (din memorie, cu precizie de 0,1 µs) ar putea diferi cu o milisecundă de ce se citește apoi din bază
    /// (PostgreSQL păstrează microsecunde și rotunjește).
    /// </summary>
    public static DateTime UtcNowToTheMillisecond(this TimeProvider time)
    {
        var now = time.GetUtcNow().UtcDateTime;
        return now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond));
    }
}
