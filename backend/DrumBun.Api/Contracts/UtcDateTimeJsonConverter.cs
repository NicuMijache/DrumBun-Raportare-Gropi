using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DrumBun.Api.Contracts;

/// <summary>
/// Scrie orele exact ca toISOString() din JavaScript: UTC, cu milisecunde, ex. „2026-12-02T12:00:00.000Z”.
/// (Implicit, .NET ar scrie până la 7 zecimale; formatul identic cu mock-ul evită orice surpriză în frontend.)
/// </summary>
public sealed class UtcDateTimeJsonConverter : JsonConverter<DateTime>
{
    private const string Format = "yyyy-MM-dd'T'HH:mm:ss.fff'Z'";

    public override DateTime Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
        DateTime.Parse(reader.GetString()!, CultureInfo.InvariantCulture,
            DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal);

    public override void Write(Utf8JsonWriter writer, DateTime value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value.ToUniversalTime().ToString(Format, CultureInfo.InvariantCulture));
}
