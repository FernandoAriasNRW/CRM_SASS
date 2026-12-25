using System.Globalization;

namespace BuildingBlocks.Application.Localization;

/// <summary>
/// Los dos idiomas de la aplicación. Cualquier otro valor, o ninguno, es español.
///
/// <b>El idioma lo manda la pantalla</b> —en <c>Accept-Language</c>, o en <c>?language=en</c> donde
/// el contenido se pide en un idioma concreto (etiquetas y plantillas)—: la traducción de la
/// interfaz es en tiempo de compilación, así que cada paquete sabe en qué idioma está. La cabecera
/// la pone la aplicación y no el navegador, que mandaría el idioma del sistema operativo.
///
/// Mientras se atiende una petición, el idioma está en <see cref="CultureInfo.CurrentUICulture"/>.
/// Un trabajo en segundo plano no tiene petición y lo pone él mismo con <see cref="Use"/>.
/// </summary>
public static class Languages
{
    public const string Spanish = "es";
    public const string English = "en";

    public static readonly IReadOnlyList<string> All = [Spanish, English];

    /// <summary>El idioma en el que se está trabajando ahora.</summary>
    public static string Current => Normalize(CultureInfo.CurrentUICulture.TwoLetterISOLanguageName);

    /// <summary>Cómo se escriben las fechas y los números en el idioma actual.</summary>
    public static CultureInfo CurrentCulture
        => CultureInfo.GetCultureInfo(Current == English ? "en-US" : "es-ES");

    public static bool IsEnglish(string? language) => string.Equals(language, English, StringComparison.OrdinalIgnoreCase);

    public static string Normalize(string? language) => IsEnglish(language) ? English : Spanish;

    /// <summary>
    /// Trabaja en este idioma hasta que se suelte. Sólo afecta a quien lo llama y a lo que llame,
    /// no a otras peticiones.
    /// </summary>
    public static IDisposable Use(string? language)
    {
        var previous = CultureInfo.CurrentUICulture;
        CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo(Normalize(language));
        return new Restore(previous);
    }

    private sealed class Restore(CultureInfo previous) : IDisposable
    {
        public void Dispose() => CultureInfo.CurrentUICulture = previous;
    }
}
