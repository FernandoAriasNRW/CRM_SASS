using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Authorization;
using BuildingBlocks.Domain;
using CustomFields.Application.DTOs;

namespace CustomFields.Application.Commands;

// Definir, cambiar y quitar campos es configurar la organización: afecta a las fichas de todos y
// quitar uno borra sus valores. Rellenarlos sólo pide poder editar el elemento.

public sealed record DefineCustomFieldCommand(
    Guid TenantId,
    string Name,
    string Type,
    string TargetEntity,
    bool IsRequired,
    IReadOnlyList<string>? Options,
    int Position,
    /// <summary>Sólo para los campos de tipo Formula; en los demás se ignora.</summary>
    string? Formula = null
) : ICommand<CustomFieldDefinitionDto>, IAuthorizeEntity
{
    public string EntityType => "Settings";
    public Guid EntityId => Guid.Empty;
    public string RequiredPermission => "Admin";
}

public sealed record UpdateCustomFieldCommand(
    Guid TenantId,
    Guid Id,
    string Name,
    bool IsRequired,
    IReadOnlyList<string>? Options,
    int Position,
    string? Formula = null
) : ICommand<bool>, IAuthorizeEntity
{
    public string EntityType => "Settings";
    public Guid EntityId => Guid.Empty;
    public string RequiredPermission => "Admin";
}

public sealed record RemoveCustomFieldCommand(
    Guid TenantId,
    Guid Id
) : ICommand<bool>, IAuthorizeEntity
{
    public string EntityType => "Settings";
    public Guid EntityId => Guid.Empty;
    public string RequiredPermission => "Admin";
}

/// <summary>
/// Guarda el valor de un campo para una entidad. Sin valor, se borra el que hubiera.
/// </summary>
public sealed record SetCustomFieldValueCommand(
    Guid TenantId,
    Guid DefinitionId,
    Guid EntityId,
    string? Value
) : ICommand<bool>;
