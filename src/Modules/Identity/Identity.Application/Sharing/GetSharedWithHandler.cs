using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Visibility;
using BuildingBlocks.Domain;
using Identity.Application.Abstractions;
using Identity.Application.Abstractions.Repositories;
using Identity.Domain.Entities;
using Identity.Domain.Permissions;

namespace Identity.Application.Sharing;

public sealed class GetSharedWithHandler(ISharingRepository repository, IVisibleEntities visibleEntities)
    : IQueryHandler<GetSharedWithQuery, IReadOnlyList<Guid>>
{
    public async Task<Result<IReadOnlyList<Guid>>> Handle(GetSharedWithQuery request, CancellationToken ct)
    {
        await visibleEntities.EnsureCanSeeAsync(request.EntityType, request.EntityId, ct);

        return Result<IReadOnlyList<Guid>>.Success(
            await repository.GetSharedWithUsersAsync(
                request.TenantId,
                PermissionTypes.FromEntityType(request.EntityType),
                request.EntityId, ct));
    }
}
