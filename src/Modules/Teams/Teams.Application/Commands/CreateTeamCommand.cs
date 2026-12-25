using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Authorization;

namespace Teams.Application.Commands;

public sealed record CreateTeamCommand(
    Guid TenantId,
    string Name,
    string Description,
    List<Guid> MemberIds) : ICommand<Guid>, IWebhookTriggered, IAuthorizeEntity
{
    public string EntityType => "Team";
    public Guid EntityId => Guid.Empty;
    public string RequiredPermission => "Write";

    public string WebhookEventName => "team.created";
}
