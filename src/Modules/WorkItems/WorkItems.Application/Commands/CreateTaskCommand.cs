using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Authorization;
using BuildingBlocks.Domain;
using MediatR;
using WorkItems.Domain.Entities;

namespace WorkItems.Application.Commands;

public sealed record CreateTaskCommand(
    Guid TenantId,
    Guid CreatedById,
    Guid ProjectId,
    string Title,
    string Description,
    Guid AssigneeId,
    decimal EstimatedHours,
        DateOnly DueDate,
        // Opcional: sin prioridad explícita, la tarea nace en la de por defecto.
        string? Priority = null,
        // Opcional: si viene, la tarea nace como subtarea de ésa.
        Guid? ParentTaskId = null,
        // Opcional: sin ella, la tarea no tiene inicio y el Gantt la pinta como un hito.
        DateOnly? StartDate = null
    ) : ICommand<WorkTask>, IWebhookTriggered, IAuthorizeEntity
{
    public string EntityType => "Task";
    public Guid EntityId => Guid.Empty;
    public string RequiredPermission => "Write";

    public string WebhookEventName => "task.created";
}
