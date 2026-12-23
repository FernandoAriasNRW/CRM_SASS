using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Serilog;
using Serilog.Core;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// Que la API escriba su registro en algún sitio con la configuración que se versiona.
///
/// Serilog sin destino no falla: arranca y calla. Así estuvo la API hasta diciembre de 2026, de
/// modo que «La siembra de datos de demostración falló» se registraba como error y nadie podía
/// leerlo.
/// </summary>
public sealed class ConfiguredLoggingTests
{
    [Fact]
    public void An_error_reaches_the_console()
    {
        var output = CaptureConsole(logger =>
            logger.ForContext(Constants.SourceContextPropertyName, "ApiHost.Program")
                .Error("error-de-prueba-del-registro"));

        output.Should().Contain("error-de-prueba-del-registro",
            "sin un destino en Serilog:WriteTo los errores del arranque no se ven");
    }

    /// <summary>SignalR manda el token de sesión en la URL, y ASP.NET la escribe en Information.</summary>
    [Theory]
    [InlineData("Microsoft.AspNetCore.Hosting.Diagnostics")]
    [InlineData("System.Net.Http.HttpClient.webhook.LogicalHandler")]
    public void Request_urls_stay_out_of_the_log(string source)
    {
        var output = CaptureConsole(logger =>
            logger.ForContext(Constants.SourceContextPropertyName, source)
                .Information("url-de-prueba?access_token=secreto"));

        output.Should().NotContain("url-de-prueba");
    }

    private static string CaptureConsole(Action<ILogger> write)
    {
        // El appsettings.json de la API, que se copia junto a las pruebas al compilar.
        var configuration = new ConfigurationBuilder()
            .AddJsonFile(Path.Combine(AppContext.BaseDirectory, "appsettings.json"), optional: false)
            .Build();

        var original = Console.Out;
        using var captured = new StringWriter();
        Console.SetOut(captured);
        try
        {
            using var logger = new LoggerConfiguration().ReadFrom.Configuration(configuration).CreateLogger();
            write(logger);
        }
        finally
        {
            Console.SetOut(original);
        }

        return captured.ToString();
    }
}
