namespace BuildingBlocks.Application.Abstractions;

/// <summary>
/// La organización para la que trabaja un proceso de segundo plano, dentro de su propio ámbito de
/// inyección.
///
/// Un trabajo como el vigilante de vencimientos no tiene petición, y por tanto no tiene token: sin
/// esto <see cref="IUserContext.TenantId"/> vale <c>Guid.Empty</c>, los filtros globales no casan
/// con ninguna fila y todo devuelve cero <b>sin dar ningún error</b>. Con
/// <c>TenantDbContext.AsTenant</c> basta cuando el trabajo toca un contexto; aquí una regla puede
/// acabar en comandos de varios módulos, y olvidarse de uno es volver al mismo silencio.
///
/// Se registra por ámbito y sólo lo rellena quien crea el suyo, así que una petición HTTP nunca lo
/// lleva puesto.
/// </summary>
public sealed class BackgroundTenant
{
    /// <summary>La organización, o nulo si esto es una petición normal.</summary>
    public Guid? TenantId { get; private set; }

    public void Set(Guid tenantId)
    {
        if (tenantId == Guid.Empty)
            throw new ArgumentException("Un trabajo de segundo plano necesita una organización", nameof(tenantId));

        // Cambiarla a mitad mezclaría en los mismos contextos filas de dos organizaciones.
        if (TenantId is { } current && current != tenantId)
            throw new InvalidOperationException("Este ámbito ya trabaja para otra organización");

        TenantId = tenantId;
    }
}
