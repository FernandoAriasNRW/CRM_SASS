using System.Linq.Expressions;
using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Visibility;
using Microsoft.EntityFrameworkCore;

namespace BuildingBlocks.Infrastructure.Persistence;

/// <summary>
/// Base de los <c>DbContext</c> con elementos que no ve toda la organización.
///
/// Añade al filtro global quién puede ver cada fila. Va ahí y no en cada consulta por lo mismo que
/// el inquilino: las listas, el detalle, los informes, la agenda y las consultas que se escriban
/// mañana lo heredan sin acordarse. Y como los comandos cargan con las mismas consultas, tampoco se
/// puede cambiar lo que no se ve.
/// </summary>
public abstract class VisibilityDbContext(
    DbContextOptions options, IUserContext? userContext, IVisibilityScope visibility) : TenantDbContext(options, userContext)
{
    protected bool SeesEverything => visibility.SeesEverything;
    protected Guid ViewerId => visibility.UserId;
    protected Guid[] ViewerTeamIds => visibility.TeamIds;
    protected Guid[] VisibleProjectIds => visibility.ProjectIds;

    protected TypeVisibility VisibilityOf(string permissionType) => visibility.Of(permissionType);

    /// <summary>
    /// Ver <see cref="IVisibilityScope.AsSystem"/>: para comprobar una regla sobre todas las filas,
    /// nunca para devolverlas.
    /// </summary>
    public IDisposable AsSystem() => visibility.AsSystem();

    /// <summary>La regla de una entidad, para pasarla a <see cref="ApplyFilters"/>.</summary>
    protected static KeyValuePair<Type, LambdaExpression> VisibleWhen<TEntity>(Expression<Func<TEntity, bool>> rule)
        => new(typeof(TEntity), rule);

    /// <summary>
    /// Sustituye a <see cref="TenantDbContext.ApplyTenantFilters"/>, con los mismos requisitos: al
    /// final de <c>OnModelCreating</c>.
    /// </summary>
    protected void ApplyFilters(ModelBuilder modelBuilder, params KeyValuePair<Type, LambdaExpression>[] rules)
        => ApplyTenantFilters(modelBuilder, new Dictionary<Type, LambdaExpression>(rules));
}
