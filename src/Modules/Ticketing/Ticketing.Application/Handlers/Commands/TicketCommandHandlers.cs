using BuildingBlocks.Application.Abstractions;
using Ticketing.Application.Abstractions;
using BuildingBlocks.Domain;
using Ticketing.Application.Abstractions.Repositories;
using Ticketing.Application.Commands;
using Ticketing.Domain.Entities;
using Ticketing.Domain.ValueObjects;

namespace Ticketing.Application.Handlers.Commands;

public sealed class CreateTicketHandler(
    TimeProvider timeProvider,
    ITicketRepository repository,
    ITicketingUnitOfWork unitOfWork) : ICommandHandler<CreateTicketCommand, Ticket>
{
  public async Task<Result<Ticket>> Handle(CreateTicketCommand request, CancellationToken cancellationToken)
  {
    var priority = TicketPriority.FromName<TicketPriority>(request.Priority);
    if (priority is null)
      return Result<Ticket>.Failure("La prioridad no es válida");

    var ticketResult = Ticket.Create(timeProvider.GetUtcNow().UtcDateTime, request.TenantId, request.CustomerId,
        request.Title, request.Description, priority);

    if (ticketResult.IsFailure)
      return Result<Ticket>.Failure(ticketResult.Error!);

    var ticket = ticketResult.Value!;
    await repository.AddAsync(ticket, cancellationToken);
    await unitOfWork.SaveChangesAsync(cancellationToken);

    return Result<Ticket>.Success(ticket);
  }
}

/// <summary>
/// La edición de un ticket: título, descripción, prioridad, estado y responsable.
///
/// <b>No existía.</b> El endpoint <c>PATCH /tickets/{id}</c> estaba publicado y la pantalla lo
/// usaba —al guardar la ficha y al arrastrar una tarjeta entre columnas— pero MediatR no tenía a
/// quién entregarle el comando, así que cada intento acababa en un 500 con «No service for type
/// IRequestHandler». El tablero devolvía la tarjeta a su sitio y decía «no se pudo mover», sin
/// más pista.
///
/// Acepta campos sueltos a propósito. Arrastrar manda sólo el estado, y la ficha manda los
/// cuatro; un comando por campo multiplicaría los viajes sin ganar nada.
/// </summary>
public sealed class UpdateTicketHandler(
    TimeProvider timeProvider,
    ITicketRepository repository,
    ITicketingUnitOfWork unitOfWork,
    ITagCatalog tagCatalog,
    ITeamDirectory teams) : ICommandHandler<UpdateTicketCommand, bool>
{
  public async Task<Result<bool>> Handle(UpdateTicketCommand request, CancellationToken cancellationToken)
  {
    var ticket = await repository.GetByIdAsync(request.TenantId, request.TicketId, cancellationToken);
    if (ticket is null)
      return Result<bool>.Failure("Ticket no encontrado");

    TicketPriority? priority = null;
    if (!string.IsNullOrWhiteSpace(request.Priority))
    {
      priority = TicketPriority.FromName<TicketPriority>(request.Priority);
      if (priority is null)
        return Result<bool>.Failure($"La prioridad no es válida: {request.Priority}");
    }

    // Se valida el estado **antes** de tocar nada. Si se aplicaran los campos uno a uno y el
    // estado resultara inválido, el ticket se quedaría con el título nuevo y el estado viejo:
    // medio guardado, y la pantalla enseñando un error como si no se hubiera guardado nada.
    TicketStatus? status = null;
    if (!string.IsNullOrWhiteSpace(request.Status))
    {
      status = TicketStatus.FromName<TicketStatus>(request.Status);
      if (status is null)
        return Result<bool>.Failure($"El estado no es válido: {request.Status}");
    }

    // El equipo tiene que existir en la organización. Ticketing no ve el módulo de equipos y
    // guardaba cualquier identificador tal cual: uno inventado, o el de un equipo de otra
    // organización, dejaba el ticket asignado a un equipo que nadie podía ver. Guid.Empty quita
    // el equipo y no se comprueba.
    if (request.TeamId is { } teamId && teamId != Guid.Empty
        && teamId != ticket.TeamId
        && await teams.GetMemberIdsAsync(request.TenantId, teamId, cancellationToken) is null)
      return Result<bool>.Failure("Equipo no encontrado");

    var updated = ticket.Update(request.Title, request.Description, priority);
    if (updated.IsFailure)
      return Result<bool>.Failure(updated.Error!);

    if (status is not null && status.Value != ticket.Status.Value)
    {
      // Por el método del dominio, no asignando el valor: es el que levanta el evento que
      // disparan las automatizaciones y las notificaciones de «tu ticket cambió de estado».
      if (!ticket.ChangeStatus(timeProvider.GetUtcNow().UtcDateTime, status))
        return Result<bool>.Failure($"Un ticket no puede pasar de «{ticket.Status.Name}» a «{request.Status}»");
    }

    if (request.Classification is not null)
    {
      if (request.Classification.Trim().Length > 100)
        return Result<bool>.Failure("La clasificación admite hasta 100 caracteres");
      ticket.Classify(request.Classification);
    }

    if (request.TeamId is not null)
      ticket.AssignTeam(request.TeamId);

    if (request.TagIds is not null)
    {
      var tagIds = TagIdList.Normalize(request.TagIds);
      var tagError = await TagIdList.ValidateAsync(tagCatalog, request.TenantId, tagIds, cancellationToken);
      if (tagError is not null)
        return Result<bool>.Failure(tagError);

      ticket.SetTags(tagIds);
    }

    if (request.AssignedAgentId is not null)
    {
      if (request.AssignedAgentId == Guid.Empty)
        ticket.Unassign();
      else if (request.AssignedAgentId != ticket.AssignedAgentId)
        ticket.AssignTo(request.AssignedAgentId.Value);
    }

    await repository.UpdateAsync(ticket, cancellationToken);
    await unitOfWork.SaveChangesAndDispatchAsync(cancellationToken);
    return Result<bool>.Success(true);
  }
}

public sealed class ChangeTicketStatusHandler(
    TimeProvider timeProvider,
    ITicketRepository repository,
    ITicketingUnitOfWork unitOfWork) : ICommandHandler<ChangeTicketStatusCommand, bool>
{
  public async Task<Result<bool>> Handle(ChangeTicketStatusCommand request, CancellationToken cancellationToken)
  {
    var ticket = await repository.GetByIdAsync(request.TenantId, request.TicketId, cancellationToken);
    if (ticket is null)
      return Result<bool>.Failure("Ticket no encontrado");

    var newStatus = TicketStatus.FromName<TicketStatus>(request.NewStatus);
    if (newStatus is null)
      return Result<bool>.Failure("El estado no es válido");

    // Domain method validates transition rules and raises TicketStatusChangedEvent
    if (!ticket.ChangeStatus(timeProvider.GetUtcNow().UtcDateTime, newStatus))
      return Result<bool>.Failure($"Un ticket no puede pasar de «{ticket.Status.Name}» a «{request.NewStatus}»");

    await repository.UpdateAsync(ticket, cancellationToken);
    await unitOfWork.SaveChangesAndDispatchAsync(cancellationToken);
    return Result<bool>.Success(true);
  }
}

public sealed class AssignTicketHandler(
    ITicketRepository repository,
    ITicketingUnitOfWork unitOfWork) : ICommandHandler<AssignTicketCommand, bool>
{
  public async Task<Result<bool>> Handle(AssignTicketCommand request, CancellationToken cancellationToken)
  {
    var ticket = await repository.GetByIdAsync(request.TenantId, request.TicketId, cancellationToken);
    if (ticket is null)
      return Result<bool>.Failure("Ticket no encontrado");

    // Domain method raises TicketAssignedEvent
    ticket.AssignTo(request.AgentId);

    await repository.UpdateAsync(ticket, cancellationToken);
    await unitOfWork.SaveChangesAsync(cancellationToken);
    return Result<bool>.Success(true);
  }
}

public sealed class CloseTicketHandler(
    TimeProvider timeProvider,
    ITicketRepository repository,
    ITicketingUnitOfWork unitOfWork) : ICommandHandler<CloseTicketCommand, bool>
{
  public async Task<Result<bool>> Handle(CloseTicketCommand request, CancellationToken cancellationToken)
  {
    var ticket = await repository.GetByIdAsync(request.TenantId, request.TicketId, cancellationToken);
    if (ticket is null)
      return Result<bool>.Failure("Ticket no encontrado");

    if (!ticket.ChangeStatus(timeProvider.GetUtcNow().UtcDateTime, TicketStatus.Closed))
      return Result<bool>.Failure("El ticket no se puede cerrar en su estado actual");

    await repository.UpdateAsync(ticket, cancellationToken);
    await unitOfWork.SaveChangesAndDispatchAsync(cancellationToken);
    return Result<bool>.Success(true);
  }
}