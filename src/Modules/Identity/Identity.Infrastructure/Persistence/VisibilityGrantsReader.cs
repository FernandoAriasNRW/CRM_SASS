using BuildingBlocks.Application.Visibility;
using Identity.Domain.Entities;
using Identity.Domain.ValueObjects;
using Microsoft.EntityFrameworkCore;

namespace Identity.Infrastructure.Persistence;

/// <summary>
/// Responde el puerto <see cref="IVisibilityGrants"/> leyendo la tabla de permisos.
///
/// Los niveles sobre todo un tipo —«los miembros editan tareas»— dicen qué se puede <b>hacer</b> con
/// lo que se ve, no qué se ve: contarlos como acceso volvería a abrir la lectura a toda la
/// organización, porque todos los roles los traen de serie. De ellos sólo cuenta «Sin acceso».
///
/// Manda lo más concreto, como en <c>EntityPermissionService</c>: lo escrito para la persona antes
/// que lo de su equipo, y eso antes que lo de su rol.
/// </summary>
public sealed class VisibilityGrantsReader(IdentityDbContext context) : IVisibilityGrants
{
    private const string NoAccess = "None";

    public VisibilityGrants Get(Guid tenantId, Guid userId, IReadOnlyCollection<Guid> teamIds)
    {
        using var _ = context.AsTenant(tenantId);

        // El rol sale de la base y no del token: a quien deja de administrar se le cierra la lectura
        // en la petición siguiente, no cuando le caduque la sesión.
        var role = context.User.AsNoTracking().Where(u => u.Id == userId).Select(u => u.Role).FirstOrDefault();
        if (role is null) return VisibilityGrants.Unknown;
        if (role == UserRole.Admin) return new VisibilityGrants(true, new Dictionary<string, TypeVisibility>());

        var roleName = role.Name;
        var rows = context.EntityPermissions.AsNoTracking()
            .Where(p => p.UserId == userId || p.RoleName == roleName || p.TeamId != null)
            .ToList()
            .Where(p => p.TeamId is null || teamIds.Contains(p.TeamId.Value));

        return new VisibilityGrants(false, rows
            .GroupBy(p => p.EntityType)
            .ToDictionary(g => g.Key, g => ToVisibility([.. g])));
    }

    private static TypeVisibility ToVisibility(IReadOnlyList<EntityPermission> rows)
    {
        var decisive = rows
            .GroupBy(p => p.EntityId)
            .Select(g => new { EntityId = g.Key, HasAccess = HasAccess([.. g]) })
            .ToList();

        return new TypeVisibility(
            IsClosed: decisive.Any(d => d.EntityId == Guid.Empty && !d.HasAccess),
            Shared: [.. decisive.Where(d => d.EntityId != Guid.Empty && d.HasAccess).Select(d => d.EntityId)],
            Denied: [.. decisive.Where(d => d.EntityId != Guid.Empty && !d.HasAccess).Select(d => d.EntityId)]);
    }

    /// <summary>Lo que dicen las filas de un mismo elemento, mandando la más concreta.</summary>
    private static bool HasAccess(IReadOnlyList<EntityPermission> rows)
    {
        var specificity = rows.Max(Specificity);
        return rows.Where(p => Specificity(p) == specificity).Any(p => p.PermissionLevel != NoAccess);
    }

    private static int Specificity(EntityPermission row) => row.UserId is not null ? 2 : row.TeamId is not null ? 1 : 0;
}
