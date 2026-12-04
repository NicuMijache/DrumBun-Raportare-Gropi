using System.Text.Json;
using System.Text.Json.Serialization;
using DrumBun.Api.Contracts;

namespace DrumBun.Api.Tests;

/// <summary>Aceleași setări JSON ca API-ul (statusuri ca text, ore ISO), pentru citirea răspunsurilor.</summary>
public static class TestJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(), new UtcDateTimeJsonConverter() },
    };

    /// <summary>Formatul orelor din frontend (toISOString): „2026-12-02T12:00:00.000Z”.</summary>
    public const string IsoPattern = @"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$";
}
