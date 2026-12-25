namespace BuildingBlocks.Application.Visibility;

/// <summary>
/// Lo que dicen los permisos guardados sobre lo que ve una persona. Lo implementa Identity, que es
/// quien tiene la tabla; lo usa <see cref="IVisibilityScope"/>.
/// </summary>
public interface IVisibilityGrants
{
    VisibilityGrants Get(Guid tenantId, Guid userId, IReadOnlyCollection<Guid> teamIds);
}
