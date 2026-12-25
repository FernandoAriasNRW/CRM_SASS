namespace Docs.Application.Handlers.Commands;

/// <summary>
/// Cómo acabó el guardado de una página.
///
/// El conflicto no es un error de la petición: está bien hecha, pero sobre un texto que ya no es el
/// último. Va aparte para que la pantalla pueda ofrecer qué hacer en vez de «no se pudo guardar».
/// </summary>
/// <param name="IsConflict">Otra persona guardó antes y no se ha escrito nada.</param>
/// <param name="Version">La versión que hay que mandar en el siguiente guardado.</param>
public record PageSaveDto(bool IsConflict, int Version);
