using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Authorization;

namespace Teams.Application.Commands;

public sealed record DeleteTeamCommand(
    Guid TenantId,
    Guid TeamId) : ICommand<bool>, IWebhookTriggered, IAuthorizeEntity
{
    public string EntityType => "Team";
    public Guid EntityId => TeamId;
    // Como al borrar una tarea: crear y editar equipos lo hacen los miembros, borrarlos no.
    public string RequiredPermission => "Admin";

    public string WebhookEventName => "team.deleted";
}
