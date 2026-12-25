using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Visibility;
using Microsoft.Extensions.DependencyInjection;

namespace BuildingBlocks.Infrastructure.Visibility;

/// <summary>
/// La visibilidad de la petición en curso, calculada la primera vez que se pregunta.
///
/// Los puertos se piden al contenedor al usarlos y no en el constructor: el <c>DbContext</c> de
/// proyectos depende de este servicio y este servicio pregunta a Projects qué proyectos se ven.
/// </summary>
public sealed class VisibilityScope(IUserContext currentUser, IServiceProvider services) : IVisibilityScope
{
    private Viewer? _viewer;

    private Viewer Current
    {
        get
        {
            // Si cambia la persona de la petición, lo calculado para la anterior no vale.
            if (_viewer is null || (!_viewer.IsForced && !_viewer.Is(currentUser.TenantId, currentUser.UserId)))
                _viewer = Viewer.Of(services, currentUser.TenantId, currentUser.UserId, isForced: false);

            return _viewer;
        }
    }

    public Guid UserId => Current.UserId;
    public bool SeesEverything => Current.SeesEverything;
    public Guid[] TeamIds => Current.TeamIds;
    public Guid[] ProjectIds => Current.ProjectIds;
    public TypeVisibility Of(string permissionType) => Current.Of(permissionType);

    public IDisposable ActAs(Guid tenantId, Guid userId) => Swap(Viewer.Of(services, tenantId, userId, isForced: true));

    public IDisposable AsSystem() => Swap(Viewer.System());

    private Restore Swap(Viewer viewer)
    {
        var previous = _viewer;
        _viewer = viewer;
        return new Restore(() => _viewer = previous);
    }

    private sealed class Restore(Action onDispose) : IDisposable
    {
        private bool _disposed;

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            onDispose();
        }
    }

    /// <summary>Una persona concreta, o el sistema, con lo que ve.</summary>
    private sealed class Viewer
    {
        private readonly Guid _tenantId;
        private readonly bool _isSystem;
        private readonly Lazy<Guid[]> _teamIds;
        private readonly Lazy<Guid[]> _projectIds;
        private readonly Lazy<VisibilityGrants> _grants;

        private Viewer(IServiceProvider? services, Guid tenantId, Guid userId, bool isSystem, bool isForced)
        {
            _tenantId = tenantId;
            _isSystem = isSystem;
            UserId = userId;
            IsForced = isForced;

            _teamIds = new(() => IsNobody || isSystem
                ? []
                : services!.GetRequiredService<ITeamDirectory>().GetTeamIds(tenantId, userId));

            _grants = new(() => IsNobody || isSystem
                ? VisibilityGrants.Unknown
                : services!.GetRequiredService<IVisibilityGrants>().Get(tenantId, userId, _teamIds.Value));

            _projectIds = new(() => IsNobody || SeesEverything
                ? []
                : services!.GetRequiredService<IProjectCatalog>().GetVisibleIds(tenantId));
        }

        public static Viewer System() => new(null, Guid.Empty, Guid.Empty, isSystem: true, isForced: true);

        /// <summary>
        /// Sin persona y sin organización no hay petición de nadie: es un trabajo de segundo plano,
        /// al que el filtro de inquilino ya cierra lo que no haya declarado con <c>AsTenant</c>.
        /// </summary>
        public static Viewer Of(IServiceProvider services, Guid tenantId, Guid userId, bool isForced)
            => new(services, tenantId, userId, isSystem: tenantId == Guid.Empty && userId == Guid.Empty, isForced);

        public Guid UserId { get; }
        public bool IsForced { get; }

        /// <summary>Un token con organización y sin persona no es el sistema: no ve nada.</summary>
        private bool IsNobody => !_isSystem && UserId == Guid.Empty;

        public bool SeesEverything => _isSystem || _grants.Value.SeesEverything;
        public Guid[] TeamIds => _teamIds.Value;
        public Guid[] ProjectIds => _projectIds.Value;

        public TypeVisibility Of(string permissionType)
        {
            if (IsNobody) return TypeVisibility.Nothing;
            return _grants.Value.ByType.GetValueOrDefault(permissionType, TypeVisibility.OwnOnly);
        }

        public bool Is(Guid tenantId, Guid userId) => _tenantId == tenantId && UserId == userId;
    }
}
