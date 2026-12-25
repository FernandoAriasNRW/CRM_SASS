using BuildingBlocks.Application.Authorization;
using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Domain;
using Docs.Application.Abstractions.Repositories;
using Docs.Application.Authorization;
using Docs.Domain.Entities;
using MediatR;

namespace Docs.Application.Handlers.Commands;

/// <param name="Version">
/// La versión sobre la que se escribió. Sin ella no se comprueba nada, que es lo que hacen las
/// integraciones que ya existían.
/// </param>
public record UpdatePageCommand(Guid PageId, string Title, string Content, int? Version = null)
    : IRequest<Result<PageSaveDto>>, IAuthorizeEntity
{
    // La página no lleva el documento, así que se comprueba el nivel sobre los documentos en general.
    // El del documento concreto lo comprueba el manejador con la página ya cargada (PagePermissions).
    public string EntityType => "Document";
    public Guid EntityId => Guid.Empty;
    public string RequiredPermission => "Write";
}

public class UpdatePageHandler(
    TimeProvider timeProvider,
    IDocumentRepository documentRepository,
    Mentions.MentionUpdater mentionUpdater,
    IUserContext userContext,
    IEntityPermissionService permissions) : IRequestHandler<UpdatePageCommand, Result<PageSaveDto>>
{
    public async Task<Result<PageSaveDto>> Handle(UpdatePageCommand request, CancellationToken cancellationToken)
    {
        var page = await documentRepository.GetPageByIdAsync(request.PageId, cancellationToken);
        if (page == null)
            return Result<PageSaveDto>.Failure("The page was not found.");

        await permissions.EnsureCanWriteAsync(userContext, page, cancellationToken);

        if (request.Version is { } version && version != page.Version)
        {
            // El mismo texto otra vez es un reintento cuya primera respuesta se perdió por el camino:
            // ya está guardado, y llamarlo conflicto enfrentaría a la persona consigo misma.
            var alreadySaved = page.Title == request.Title && page.Content == request.Content;
            return Result<PageSaveDto>.Success(new PageSaveDto(!alreadySaved, page.Version));
        }

        page.UpdateContent(timeProvider.GetUtcNow().UtcDateTime, request.Title, request.Content);

        if (!await documentRepository.TrySaveChangesAsync(cancellationToken))
            return Result<PageSaveDto>.Success(new PageSaveDto(true, page.Version));

        // Las menciones se vuelven a leer **del contenido que se acaba de guardar**, no de lo que
        // mande el cliente. Es lo que impide que el documento diga una cosa y la tabla otra:
        // alguien borra la mención del texto y la tarea seguiría enseñando el documento para
        // siempre.
        //
        // Va después de guardar y no en la misma transacción a propósito: si esto fallara, se
        // perdería la actualización del índice de menciones, no el contenido de la persona. El
        // índice se rehace al siguiente guardado; el texto no se recupera.
        await mentionUpdater.UpdateAsync(
            userContext.TenantId, page.DocumentId, page.Id, request.Content, cancellationToken);

        return Result<PageSaveDto>.Success(new PageSaveDto(false, page.Version));
    }
}
