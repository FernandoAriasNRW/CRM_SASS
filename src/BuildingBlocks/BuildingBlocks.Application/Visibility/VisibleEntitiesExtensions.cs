namespace BuildingBlocks.Application.Visibility;

public static class VisibleEntitiesExtensions
{
    /// <summary>Lanza <see cref="UnauthorizedAccessException"/> (un 403) si no lo ve.</summary>
    public static async Task EnsureCanSeeAsync(
        this IVisibleEntities entities, string entityType, Guid entityId, CancellationToken ct = default)
    {
        // El mismo mensaje exista o no: decir «no existe» a unos y «no puedes verlo» a otros
        // confirmaría qué identificadores son de verdad.
        if (!await entities.CanSeeAsync(entityType, entityId, ct))
            throw new UnauthorizedAccessException("No tienes acceso a este elemento.");
    }
}
