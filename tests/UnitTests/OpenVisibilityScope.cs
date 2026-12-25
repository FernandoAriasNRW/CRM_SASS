using BuildingBlocks.Application.Visibility;

namespace UnitTests;

/// <summary>Sin restricción de lectura, para las pruebas que miran otra cosa.</summary>
internal sealed class OpenVisibilityScope : IVisibilityScope
{
    public Guid UserId { get; } = Guid.NewGuid();
    public bool SeesEverything => true;
    public Guid[] TeamIds => [];
    public Guid[] ProjectIds => [];
    public TypeVisibility Of(string permissionType) => TypeVisibility.OwnOnly;
    public IDisposable ActAs(Guid tenantId, Guid userId) => throw new NotSupportedException();
    public IDisposable AsSystem() => throw new NotSupportedException();
}
