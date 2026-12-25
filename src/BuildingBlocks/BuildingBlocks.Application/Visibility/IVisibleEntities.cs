namespace BuildingBlocks.Application.Visibility;

/// <summary>
/// Si quien hace la petición ve un elemento concreto de otro módulo.
///
/// Lo necesita lo que cuelga de un elemento sin ser suyo: el hilo de comentarios de una tarea, los
/// campos personalizados de un ticket, compartir un proyecto. Quien no ve el elemento tampoco ve ni
/// toca lo que cuelga de él. Lo implementa el host, que conoce a todos los módulos.
/// </summary>
public interface IVisibleEntities
{
    /// <summary>
    /// Cuenta también lo archivado y lo que está en la papelera. De un tipo que no se comprueba
    /// aquí —un comentario, un equipo— devuelve <c>true</c>: lo protege su propio módulo.
    /// </summary>
    Task<bool> CanSeeAsync(string entityType, Guid entityId, CancellationToken ct = default);
}
