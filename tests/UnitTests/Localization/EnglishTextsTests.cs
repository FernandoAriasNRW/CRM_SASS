using System.Text.RegularExpressions;
using BuildingBlocks.Application.Localization;
using FluentAssertions;
using Xunit;

namespace UnitTests.Localization;

/// <summary>
/// La aplicación funciona en español y en inglés: todo lo que escribe la API tiene los dos.
/// </summary>
public sealed class EnglishTextsTests
{
    private static string Src()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "CrmSaaS.sln")))
            dir = dir.Parent;

        dir.Should().NotBeNull("las pruebas se ejecutan dentro del repositorio, que tiene CrmSaaS.sln en la raíz");
        return Path.Combine(dir!.FullName, "src");
    }

    private static string[] Holes(string text)
        => Regex.Matches(text, @"\{(\d+)").Select(m => m.Groups[1].Value).Order().ToArray();

    [Fact]
    public void Every_text_of_the_api_has_its_English_version()
    {
        var texts = SourceTexts.ReadAll(Src());
        texts.Count.Should().BeGreaterThan(400, "si no, el lector ha dejado de encontrar los textos y la prueba no prueba nada");

        texts.Where(t => !Texts.English.ContainsKey(t.Key))
            .Select(t => $"\"{t.Key}\"  ({t.Location})")
            .Should().BeEmpty("cada texto que ve el usuario va también en Localization/messages.en.json");
    }

    [Fact]
    public void The_English_version_uses_the_same_holes()
        => Texts.English.Where(t => !Holes(t.Key).SequenceEqual(Holes(t.Value))).Select(t => t.Key)
            .Should().BeEmpty("un hueco de menos se come un dato y uno de más sale escrito tal cual");

    [Theory]
    [InlineData("Ticket no encontrado", "Ticket not found")]
    [InlineData("«01/40/2026» no es una fecha", "“01/40/2026” is not a date")]
    // Lo que cae en un hueco se traduce sólo si es un texto de la aplicación.
    [InlineData("«Cerrado» ahora está en «En progreso».", "“Cerrado” is now “In progress”.")]
    // De dos que casan, el más concreto.
    [InlineData("Ana (ana@a.com) ya puede entrar.", "Ana (ana@a.com) can now sign in.")]
    // Uno dentro de otro: el motivo de un fallo.
    [InlineData("No se pudo generar el informe: El informe ya no existe", "The report could not be generated: The report no longer exists")]
    // Una constante con el valor pegado detrás.
    [InlineData("Estos eventos no existen: a.b, c.d", "These events do not exist: a.b, c.d")]
    [InlineData("«Mayor que» no se puede aplicar a Estado, que es de tipo Text", "“Greater than” cannot be applied to Status, which is of type Text")]
    // Varias líneas dentro de un hueco, y lo que no está en el catálogo.
    [InlineData("«uno\ndos» está hecha.", "“uno\ndos” is done.")]
    [InlineData("Algo que escribió una persona", "Algo que escribió una persona")]
    public void A_filled_in_text_is_recognised_and_translated(string spanish, string english)
    {
        Texts.Translate(spanish, "en").Should().Be(english);
        Texts.Translate(spanish, "es").Should().Be(spanish);
    }

    [Fact]
    public void The_current_language_is_used_and_given_back()
    {
        using (Languages.Use("en"))
        {
            Texts.Format("sobre {0:N0} filas", 1234).Should().Be("over 1,234 rows");
            Languages.Current.Should().Be("en");
        }

        using (Languages.Use("fr"))
            Texts.Format("sobre {0:N0} filas", 12345).Should().Be("sobre 12.345 filas", "lo que no es inglés es español");
    }
}
