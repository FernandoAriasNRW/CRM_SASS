using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Authorization;

namespace Teams.Application.Commands;

public sealed record UpdateTeamCommand(
    Guid TenantId,
    Guid TeamId,
    string Name,
    string Description,
    List<Guid>? MemberIds) : ICommand<bool>, IWebhookTriggered, IAuthorizeEntity
{
    public string EntityType => "Team";
    public Guid EntityId => TeamId;
    public string RequiredPermission => "Write";

    public string WebhookEventName => "team.updated";
}
