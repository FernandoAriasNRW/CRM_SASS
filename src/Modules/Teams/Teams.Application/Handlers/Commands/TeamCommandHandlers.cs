using BuildingBlocks.Application.Abstractions;
using Teams.Application.Abstractions;
using BuildingBlocks.Domain;
using Teams.Application.Abstractions.Repositories;
using Teams.Application.Commands;
using Teams.Domain.Entities;
using Teams.Domain.ValueObjects;

namespace Teams.Application.Handlers.Commands;

public sealed class CreateTeamCommandHandler(
    TimeProvider timeProvider,
    ITeamRepository repository,
    ITeamsUnitOfWork unitOfWork) : ICommandHandler<CreateTeamCommand, Guid>
{
    public async Task<Result<Guid>> Handle(CreateTeamCommand request, CancellationToken cancellationToken)
    {
        var team = Team.Create(timeProvider.GetUtcNow().UtcDateTime, request.TenantId, request.Name, request.Description);

        // Por SetMembers y no uno a uno: así el alta anuncia quién entra, igual que una edición.
        team.SetMembers(timeProvider.GetUtcNow().UtcDateTime, request.MemberIds ?? []);

        await repository.AddAsync(team, cancellationToken);

        // Se reparten los eventos: de aquí salen la etiqueta automática del equipo y el aviso a
        // quienes entran en él.
        await unitOfWork.SaveChangesAndDispatchAsync(cancellationToken);

        return Result<Guid>.Success(team.Id);
    }
}

public sealed class UpdateTeamCommandHandler(
    TimeProvider timeProvider,
    ITeamRepository repository,
    ITeamsUnitOfWork unitOfWork) : ICommandHandler<UpdateTeamCommand, bool>
{
    public async Task<Result<bool>> Handle(UpdateTeamCommand request, CancellationToken cancellationToken)
    {
        var team = await repository.GetByIdAsync(request.TenantId, request.TeamId, cancellationToken);
        if (team is null) return Result<bool>.Failure("Equipo no encontrado");

        team.Update(request.Name, request.Description);

        // Sin lista, los miembros no se tocan. Este handler ignoraba la lista siempre: la
        // pantalla de administración mandaba a quién había marcado y el equipo seguía igual.
        if (request.MemberIds is not null)
            team.SetMembers(timeProvider.GetUtcNow().UtcDateTime, request.MemberIds);

        await repository.UpdateAsync(team, cancellationToken);
        await unitOfWork.SaveChangesAndDispatchAsync(cancellationToken);
        return Result<bool>.Success(true);
    }
}

public sealed class DeleteTeamCommandHandler(
    TimeProvider timeProvider,
    ITeamRepository repository,
    ITeamsUnitOfWork unitOfWork) : ICommandHandler<DeleteTeamCommand, bool>
{
    public async Task<Result<bool>> Handle(DeleteTeamCommand request, CancellationToken cancellationToken)
    {
        var team = await repository.GetByIdAsync(request.TenantId, request.TeamId, cancellationToken);
        if (team is null) return Result<bool>.Failure("Equipo no encontrado");

        team.Delete(timeProvider.GetUtcNow().UtcDateTime);
        await repository.UpdateAsync(team, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return Result<bool>.Success(true);
    }
}
