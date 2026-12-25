using System.Text.Json;
using System.Text.Json.Serialization;

namespace BuildingBlocks.Application.Localization;

/// <summary>
/// Escribe un campo del JSON en el idioma de quien lo pide.
///
/// Para los textos que la API escribe y devuelve dentro de una respuesta correcta —el motivo de una
/// exportación fallida, el nombre de una medida—. No se pone en lo que escribe una persona.
/// </summary>
public sealed class TranslatedTextConverter : JsonConverter<string>
{
    public override string? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        => reader.GetString();

    public override void Write(Utf8JsonWriter writer, string value, JsonSerializerOptions options)
        => writer.WriteStringValue(Texts.Translate(value));
}
