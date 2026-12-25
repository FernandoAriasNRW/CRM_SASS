using System.Globalization;
using BuildingBlocks.Application.Localization;
using Microsoft.AspNetCore.Localization;

namespace ApiHost.Startup;

/// <summary>
/// El idioma de cada petición, de la cabecera <c>Accept-Language</c> que manda la pantalla.
///
/// <b>Cambia el idioma de los textos y no la cultura entera.</b> Con la cultura cambiarían también
/// cómo se leen y escriben fechas y números en cualquier sitio que no la diga, y una misma petición
/// guardaría cosas distintas según el idioma de quien la hace.
/// </summary>
public static class LocalizationSetup
{
    public static void UseRequestLanguage(this WebApplication app)
        => app.UseRequestLocalization(new RequestLocalizationOptions
        {
            DefaultRequestCulture = new RequestCulture(CultureInfo.CurrentCulture, new CultureInfo(Languages.Spanish)),
            SupportedCultures = [CultureInfo.CurrentCulture],
            SupportedUICultures = Languages.All.Select(language => new CultureInfo(language)).ToList(),
            RequestCultureProviders = [new AcceptLanguageHeaderRequestCultureProvider()],
        });
}
