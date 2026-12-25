namespace BuildingBlocks.Application.Visibility;

/// <param name="SeesEverything">Administra la organización.</param>
/// <param name="ByType">Por tipo de permiso. Un tipo que no está no tiene nada escrito.</param>
public sealed record VisibilityGrants(bool SeesEverything, IReadOnlyDictionary<string, TypeVisibility> ByType)
{
    /// <summary>Para quien no existe en la organización: no ve nada.</summary>
    public static readonly VisibilityGrants Unknown = new(false, new Dictionary<string, TypeVisibility>());
}
