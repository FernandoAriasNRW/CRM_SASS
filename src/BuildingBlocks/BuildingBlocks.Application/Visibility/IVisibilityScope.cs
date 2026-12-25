namespace BuildingBlocks.Application.Visibility;

/// <summary>
/// Qué puede ver quien está haciendo la petición.
///
/// <b>La lectura está cerrada por defecto:</b> cada persona ve lo suyo —lo que creó, lo que lleva—
/// y lo que se ha compartido con ella o con uno de sus equipos. Quien administra lo ve todo. Hasta
/// ahora bastaba con ser de la organización para leer cualquier cosa.
///
/// Aquí está lo que los módulos no pueden saber solos; qué es «suyo» lo dice cada
/// <c>DbContext</c> en su filtro global, para que ninguna consulta se olvide de aplicarlo.
///
/// Las propiedades se leen al ejecutar cada consulta, así que son síncronas, y sólo van a la base
/// la primera vez que hacen falta en la petición.
/// </summary>
public interface IVisibilityScope
{
    /// <summary>Quién mira. <c>Guid.Empty</c> en los trabajos de segundo plano.</summary>
    Guid UserId { get; }

    /// <summary>Sin restricción: quien administra, y los trabajos que no hace ninguna persona.</summary>
    bool SeesEverything { get; }

    /// <summary>Los equipos a los que pertenece.</summary>
    Guid[] TeamIds { get; }

    /// <summary>
    /// Los proyectos que ve. Quien ve un proyecto ve lo que cuelga de él: sus tareas, sus
    /// documentos y sus eventos.
    /// </summary>
    Guid[] ProjectIds { get; }

    /// <summary>Lo compartido y lo vetado de un tipo de elemento, por su nombre en la tabla de permisos.</summary>
    TypeVisibility Of(string permissionType);

    /// <summary>
    /// Mira con los ojos de otra persona hasta que se cierre el ámbito. Es para lo que se hace en
    /// segundo plano por encargo de alguien: el informe que pidió un miembro lleva sólo lo que ese
    /// miembro ve.
    /// </summary>
    IDisposable ActAs(Guid tenantId, Guid userId);

    /// <summary>
    /// Mira sin restricción hasta que se cierre el ámbito. Es para lo que hace el sistema dentro de
    /// la petición de una persona —una automatización, comprobar un ciclo—, nunca para devolverle
    /// datos.
    /// </summary>
    IDisposable AsSystem();
}
