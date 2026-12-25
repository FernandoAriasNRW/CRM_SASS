using BuildingBlocks.Application.Localization;
using Notifications.Domain.Entities;

namespace Notifications.Application.DTOs;

public sealed record NotificationDto(
    Guid Id,
    Guid TenantId,
    Guid RecipientUserId,
    Guid? SenderUserId,
    string Type,
    string Status,
    string Subject,
    string Body,
    string? Metadata,
    DateTime CreatedAt,
    DateTime? SentAt,
    DateTime? ReadAt,
    string? Kind = null,
    string? EntityType = null,
    Guid? EntityId = null)
{
    /// <summary>
    /// Mapea una entidad Notification a un DTO de forma segura.
    /// </summary>
    public static NotificationDto FromEntity(Notification notification)
    {
        return new NotificationDto(
            notification.Id,
            notification.TenantId,
            notification.RecipientUserId,
            notification.SenderUserId,
            notification.TypeValue,
            notification.StatusValue,
            notification.Subject,
            notification.Body,
            notification.Metadata,
            notification.CreatedAt,
            notification.SentAt,
            notification.ReadAt,
            notification.Kind,
            notification.EntityType,
            notification.EntityId
        );
    }

    /// <summary>
    /// El aviso en el idioma de quien lo lee: se guardan en español.
    ///
    /// Sólo se traduce lo que escribió la aplicación. Un aviso sin tipo lo redactó una persona, y el
    /// cuerpo de un comentario, una mención o un mensaje del chat es lo que alguien dijo.
    /// </summary>
    public NotificationDto In(string language) => Kind is null ? this : this with
    {
        Subject = Texts.Translate(Subject, language),
        Body = NotificationCatalog.QuotesSomeone(Kind) ? Body : Texts.Translate(Body, language),
    };
}