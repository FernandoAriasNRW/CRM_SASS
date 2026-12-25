using System.Text.Json;
using System.Text.RegularExpressions;

namespace BuildingBlocks.Application.Localization;

/// <summary>
/// La versión en inglés de los textos que escribe la API: errores, avisos, informes y correos.
///
/// <b>El código sigue escribiendo en español</b>, que es el idioma de origen igual que en la web, y
/// el inglés está en <c>messages.en.json</c>, con el texto español como clave y huecos numerados:
/// <c>"«{0}» no es una fecha": "“{0}” is not a date"</c>. Un hueco <c>{0:t}</c> en el inglés dice que lo
/// que cae ahí también se traduce, como el nombre de un estado.
///
/// <b>Se traduce al salir, no al escribir.</b> Un <c>Result.Failure</c> lleva el texto español hasta
/// el borde de la API; así ningún módulo tiene que saber de idiomas, y lo que se guarda —un aviso,
/// el motivo de un fallo— cada persona lo lee en el suyo. De ahí que haya que reconocer un texto
/// con los huecos ya rellenos.
///
/// Un texto sin versión en inglés sale en español: es feo, no es un fallo. Que no falte ninguno lo
/// vigila <c>EnglishTextsTests</c>.
/// </summary>
public static class Texts
{
    private sealed record Pattern(Regex Expression, string English);

    private static readonly Regex Hole = new(@"\{(\d+)(:[^}]*)?\}");

    private static readonly Lazy<IReadOnlyDictionary<string, string>> Catalog = new(Load);

    private static readonly Lazy<IReadOnlyList<Pattern>> Patterns = new(() => Catalog.Value
        .Where(entry => Hole.IsMatch(entry.Key))
        // El que más texto fijo tiene va primero: «{0} tiene cambios.» también casaría con lo que
        // describe mejor «{0} ({1}) tiene cambios.».
        .OrderByDescending(entry => Hole.Replace(entry.Key, "").Length)
        .Select(entry => new Pattern(ToExpression(entry.Key), entry.Value))
        .ToList());

    /// <summary>Todos los textos con versión en inglés, por su texto español.</summary>
    public static IReadOnlyDictionary<string, string> English => Catalog.Value;

    /// <summary>El texto en el idioma actual, o en el que se pida.</summary>
    public static string Translate(string text, string? language = null)
    {
        if (!Languages.IsEnglish(language ?? Languages.Current) || string.IsNullOrWhiteSpace(text))
            return text;

        if (Catalog.Value.TryGetValue(text, out var exact)) return exact;

        foreach (var pattern in Patterns.Value)
        {
            var match = pattern.Expression.Match(text);
            if (!match.Success) continue;

            return Hole.Replace(pattern.English, hole =>
            {
                var value = match.Groups[$"h{hole.Groups[1].Value}"].Value;
                return hole.Groups[2].Value == ":t" ? Translate(value, Languages.English) : value;
            });
        }

        return text;
    }

    /// <summary>
    /// Compone un texto con sus valores en el idioma actual. Para lo que se escribe directamente en
    /// el idioma de quien lee, como un informe: <c>Texts.Format("sobre {0} filas", rows)</c>.
    /// </summary>
    public static string Format(string text, params object[] values)
        => string.Format(Languages.CurrentCulture, Translate(text).Replace(":t}", "}"), values);

    private static Regex ToExpression(string key)
    {
        var expression = Hole.Replace(Regex.Escape(key).Replace(@"\{", "{"), hole => $"(?<h{hole.Groups[1].Value}>.*?)");
        return new Regex($"^{expression}$", RegexOptions.Singleline | RegexOptions.NonBacktracking);
    }

    private static IReadOnlyDictionary<string, string> Load()
    {
        using var stream = typeof(Texts).Assembly.GetManifestResourceStream("messages.en.json")
            ?? throw new InvalidOperationException("Falta messages.en.json en el ensamblado");

        return JsonSerializer.Deserialize<Dictionary<string, string>>(stream)!;
    }
}
