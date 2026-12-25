using BuildingBlocks.Application.Localization;
using Microsoft.AspNetCore.Http.HttpResults;

namespace ApiHost.Infrastructure;

/// <summary>
/// Pasa los errores que devuelven los endpoints al idioma de quien pregunta.
///
/// Los módulos devuelven el mensaje en español (<c>Results.BadRequest(result.Error)</c>) y algunos
/// endpoints lo comparan para elegir el código de estado, así que traducir antes de este punto los
/// rompería. Las excepciones no pasan por aquí: las escribe <see cref="GlobalExceptionHandler"/>.
/// </summary>
public sealed class TranslatedErrorsFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var result = await next(context);

        switch (result)
        {
            case ProblemHttpResult { ProblemDetails: var problem }:
                if (problem.Title is not null) problem.Title = Texts.Translate(problem.Title);
                if (problem.Detail is not null) problem.Detail = Texts.Translate(problem.Detail);
                return result;

            case IValueHttpResult { Value: string message } and IStatusCodeHttpResult { StatusCode: >= 400 and var status }:
                return Results.Json(Texts.Translate(message), statusCode: status);

            default:
                return result;
        }
    }
}
