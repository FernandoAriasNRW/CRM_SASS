using ApiHost.Calendar;
using ApiHost.Infrastructure;
using BuildingBlocks.Application.Localization;
using Automations.Presentation.Endpoints;
using Calendar.Presentation.Endpoints;
using Comments.Presentation.Endpoints;
using Communication.Presentation.Endpoints;
using CustomFields.Presentation.Endpoints;
using Docs.Presentation.Endpoints;
using Identity.Presentation.Endpoints;
using Notifications.Presentation.Endpoints;
using Projects.Presentation.Endpoints;
using Reporting.Presentation.Endpoints;
using Tags.Presentation.Endpoints;
using Teams.Presentation.Endpoints;
using Ticketing.Presentation.Endpoints;
using Webhook.Presentation.Endpoints;
using WorkItems.Presentation.Endpoints;
using Microsoft.AspNetCore.SignalR;

namespace ApiHost.Startup;

public static class EndpointRegistration
{
    public static void MapApplicationEndpoints(this WebApplication app)
    {
        // Health checks: /health/live responde si el proceso está vivo;
        // /health/ready sólo si además las dependencias (BD) responden.
        app.MapHealthChecks("/health/live", new Microsoft.AspNetCore.Diagnostics.HealthChecks.HealthCheckOptions
        {
            Predicate = _ => false
        }).AllowAnonymous();

        app.MapHealthChecks("/health/ready").AllowAnonymous();

        // Los módulos responden en español; al salir, el mensaje pasa al idioma de quien pregunta.
        var api = app.MapGroup("").AddEndpointFilter<TranslatedErrorsFilter>();

        api.MapIdentityEndpoints();
        api.MapProjectsEndpoints();
        api.MapWorkItemsEndpoints();
        api.MapTicketingEndpoints();
        api.MapNotificationsEndpoints();
        api.MapCommunicationEndpoints();
        api.MapCalendarEndpoints();
        api.MapAgendaEndpoints();
        api.MapReportingEndpoints();
        api.MapWebhookEndpoints();
        api.MapTeamsEndpoints();
        api.MapTagsEndpoints();
        api.MapCustomFieldsEndpoints();
        api.MapAutomationsEndpoints();
        api.MapCommentsEndpoints();
        api.MapDocsEndpoints();

        // Sembrar la demostración a mano. No existe salvo que la configuración lo pida
        // (`DemoData:AllowSeedEndpoint`), en cualquier entorno, y exige rol Admin. Antes dependía
        // de no estar en producción: cualquier entorno de pruebas o de preproducción lo tenía
        // abierto sin que nadie lo hubiera decidido.
        if (SeedingSettings.From(app.Configuration).AllowSeedEndpoint)
        {
            app.MapPost("/api/v1/admin/seed-database", async (Services.DataSeederService seeder, CancellationToken ct) =>
            {
                await seeder.SeedAllAsync(ct);
                return Results.Ok(new { Message = Texts.Translate("Datos de demostración sembrados") });
            })
            .RequireAuthorization(policy => policy.RequireRole("Admin"))
            .WithName("SeedDatabase")
            .WithOpenApi();
        }

        app.MapHub<NotificationsHub>("/hubs/notifications");
        app.MapHub<WorkItems.Presentation.Hubs.BoardHub>("/hubs/board");
        app.MapHub<Ticketing.Presentation.Hubs.TicketsHub>("/hubs/tickets");
    }
}

/// <summary>
/// El hub de notificaciones no tiene métodos propios: los avisos se empujan desde el servidor a
/// la persona que los recibe (<see cref="ApiHost.Notifications.NotificationPush"/>).
///
/// <b>Exige sesión.</b> No la pedía, y no importaba porque nadie empujaba nada por aquí. Ahora cada
/// aviso va a su destinatario por su identificador, que SignalR saca del token: sin token no hay
/// a quién mandarle nada.
///
/// La pantalla dice en qué idioma está (<c>?language=en</c>) y la conexión entra en el grupo de esa
/// persona y ese idioma. Va en la dirección y no en una cabecera porque un WebSocket abierto desde
/// el navegador no admite cabeceras propias.
/// </summary>
[Microsoft.AspNetCore.Authorization.Authorize]
public class NotificationsHub : Hub
{
    public static string GroupOf(string userId, string language) => $"notifications:{userId}:{language}";

    public override async Task OnConnectedAsync()
    {
        var language = Languages.Normalize(Context.GetHttpContext()?.Request.Query["language"]);

        if (Context.UserIdentifier is { } userId)
            await Groups.AddToGroupAsync(Context.ConnectionId, GroupOf(userId, language));

        await base.OnConnectedAsync();
    }
}
