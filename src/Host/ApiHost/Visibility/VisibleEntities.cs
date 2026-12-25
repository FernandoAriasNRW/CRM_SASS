using BuildingBlocks.Application.Visibility;
using BuildingBlocks.Domain;
using Docs.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Projects.Infrastructure.Persistence;
using Reporting.Infrastructure.Persistence;
using Ticketing.Infrastructure.Persistence;
using WorkItems.Infrastructure.Persistence;

namespace ApiHost.Visibility;

/// <summary>
/// Responde el puerto <see cref="IVisibleEntities"/>. Vive en el host porque pregunta a varios
/// módulos. No repite quién ve qué: pregunta si la fila sale con los filtros globales puestos.
/// </summary>
public sealed class VisibleEntities(
    IVisibilityScope visibility,
    WorkItemsDbContext tasks,
    TicketingDbContext tickets,
    ProjectsDbContext projects,
    DocsDbContext docs,
    ReportingDbContext reports) : IVisibleEntities
{
    /// <summary>Un comentario en línea de un documento. Lo nombra así el módulo de comentarios.</summary>
    private const string Annotation = Comments.Domain.Entities.CommentableEntityTypes.Annotation;

    public async Task<bool> CanSeeAsync(string entityType, Guid entityId, CancellationToken ct = default)
    {
        // Quien lo ve todo no necesita la consulta.
        if (visibility.SeesEverything) return true;

        switch (entityType)
        {
            case EntityTypes.Task:
                using (tasks.IncludeHidden(deleted: true, archived: true))
                    return await tasks.Tasks.AsNoTracking().AnyAsync(t => t.Id == entityId, ct);

            case EntityTypes.Ticket:
                using (tickets.IncludeHidden(deleted: true, archived: true))
                    return await tickets.Tickets.AsNoTracking().AnyAsync(t => t.Id == entityId, ct);

            case EntityTypes.Project:
                using (projects.IncludeHidden(deleted: true, archived: true))
                    return await projects.Projects.AsNoTracking().AnyAsync(p => p.Id == entityId, ct);

            case EntityTypes.Document:
                using (docs.IncludeHidden(deleted: true, archived: true))
                    return await docs.Documents.AsNoTracking().AnyAsync(d => d.Id == entityId, ct);

            case Annotation:
                using (docs.IncludeHidden(deleted: true, archived: true))
                    return await docs.DocumentAnnotations.AsNoTracking().AnyAsync(a => a.Id == entityId, ct);

            case "Report":
                using (reports.IncludeHidden(deleted: true))
                    return await reports.Reports.AsNoTracking().AnyAsync(r => r.Id == entityId, ct);

            default:
                return true;
        }
    }
}
