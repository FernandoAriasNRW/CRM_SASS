using ApiHost.Startup;
using BuildingBlocks.Application.Localization;
using Microsoft.AspNetCore.SignalR;
using Notifications.Application.DTOs;
using Notifications.Application.Sending;

namespace ApiHost.Notifications;

/// <summary>
/// Empuja un aviso a la pantalla de quien lo recibe, por el hub de notificaciones.
///
/// Va a la persona: SignalR identifica cada conexión por el usuario del token
/// (<c>NameIdentifier</c>), y los identificadores de persona son únicos entre organizaciones, así
/// que un aviso no puede caer en la pantalla de otra.
///
/// La pantalla escuchaba <c>notification_received</c> desde el principio y nadie lo mandaba: los
/// avisos sólo aparecían al recargar.
///
/// <b>Cada pantalla lo recibe en su idioma.</b> Una persona puede tener la aplicación abierta en los
/// dos, así que el idioma es de la conexión y no de la persona: ver <see cref="NotificationsHub"/>.
/// </summary>
public sealed class NotificationPush(IHubContext<NotificationsHub> hub) : INotificationPush
{
    public Task PushAsync(Guid userId, NotificationDto notification, CancellationToken ct = default)
        => Task.WhenAll(Languages.All.Select(language => hub.Clients
            .Group(NotificationsHub.GroupOf(userId.ToString(), language))
            .SendAsync("notification_received", notification.In(language), ct)));
}
