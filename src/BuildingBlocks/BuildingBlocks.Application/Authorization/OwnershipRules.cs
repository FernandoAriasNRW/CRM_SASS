namespace BuildingBlocks.Application.Authorization;

/// <summary>
/// Quién puede cambiar o borrar algo que es de una persona: un mensaje, un evento, un informe.
/// Puede su dueño, un administrador, y quien tenga el nivel <c>Full</c> sobre ese tipo.
///
/// Las dos últimas las resuelve <see cref="IEntityPermissionService"/>. Se pide <c>Admin</c> y no
/// <c>Write</c> porque los miembros tienen <c>Write</c> por defecto: con ese nivel podrían tocar lo
/// de los demás, que es justo lo que se quiere impedir.
/// </summary>
public static class OwnershipRules
{
    public const string ManagePermission = "Admin";

    /// <summary>Lanza <see cref="UnauthorizedAccessException"/> (un 403) si no puede.</summary>
    public static async Task EnsureOwnerOrManagerAsync(
        this IEntityPermissionService permissions,
        Guid tenantId,
        Guid userId,
        Guid ownerId,
        string entityType,
        Guid entityId,
        CancellationToken cancellationToken)
    {
        if (userId != Guid.Empty && ownerId == userId)
            return;

        if (await permissions.HasPermissionAsync(
                tenantId, userId, entityType, entityId, ManagePermission, cancellationToken))
            return;

        throw new UnauthorizedAccessException(
            $"Sólo su autor o un administrador puede cambiar este elemento ({entityType} {entityId}).");
    }
}
