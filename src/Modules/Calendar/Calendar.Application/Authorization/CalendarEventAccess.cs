using BuildingBlocks.Application.Authorization;
using Calendar.Domain.Entities;

namespace Calendar.Application.Authorization;

/// <summary>
/// Quién puede cambiar un evento: quien lo organiza o un administrador. Lo usan todos los cambios,
/// también restaurarlo de la papelera; quién lo ve lo decide el filtro de lectura (<c>CalendarDbContext</c>).
/// </summary>
public static class CalendarEventAccess
{
    private const string EntityType = "CalendarEvent";

    /// <summary>Lanza <see cref="UnauthorizedAccessException"/> (un 403) si no puede.</summary>
    public static Task EnsureCanManageAsync(
        this IEntityPermissionService permissions, CalendarEvent calendarEvent, Guid userId, CancellationToken ct)
        => permissions.EnsureOwnerOrManagerAsync(
            calendarEvent.TenantId, userId, calendarEvent.OrganizerId, EntityType, calendarEvent.Id, ct);
}
