using BuildingBlocks.Domain.Primitives;

namespace WorkItems.Infrastructure.Persistence;

/// <summary>
/// De quién es la tarea madre de una subtarea. Sólo lectura, sobre la misma tabla que las tareas.
///
/// Existe para el filtro de visibilidad: quien tiene una tarea ve sus subtareas, las cree quien las
/// cree. Un filtro global no puede preguntar por su propia entidad —se aplicaría a sí mismo sin
/// fin—, y ésta no lleva el suyo.
/// </summary>
internal sealed class ParentTask : ITenantEntity
{
    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid CreatedById { get; private set; }
    public Guid AssigneeId { get; private set; }
}
