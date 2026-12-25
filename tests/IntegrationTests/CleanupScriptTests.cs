using FluentAssertions;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// Que el script de limpieza siga valiendo para el esquema de hoy.
///
/// Se quedó atrás en cuanto se renombraron las tablas y nadie lo supo: no lo ejecuta la aplicación
/// ni lo compila nadie. Aquí corre contra la base que dejan las migraciones, sin guardar nada, que
/// es lo que hace si no se le pide otra cosa.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class CleanupScriptTests(CrmApiFactory factory)
{
    private const string ScriptPath = "scripts/db/limpiar-huerfanos-y-duplicados.sql";

    [Theory]
    [InlineData("", "se conserva", 1)]
    [InlineData("SET @borrar_organizaciones = 1;\n", "se borra entera", 0)]
    public async Task The_cleanup_script_runs_on_the_current_schema_and_changes_nothing_unless_asked(
        string options, string announced, int documentsLeft)
    {
        // Crear el cliente arranca la API, que aplica las migraciones y siembra.
        using var client = factory.CreateClient();

        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (folder is not null && !File.Exists(Path.Combine(folder.FullName, ScriptPath))) folder = folder.Parent;
        folder.Should().NotBeNull($"{ScriptPath} tiene que existir en el repositorio");

        // Una organización sin usuarios con un documento dentro, creada en la misma transacción que el
        // script deshace al terminar: las demás pruebas usan esta base.
        const string start = "START TRANSACTION;";
        const string end = "-- ── Cierre";
        const string abandoned = "'99999999-9999-9999-9999-999999999999'";
        var script = await File.ReadAllTextAsync(Path.Combine(folder!.FullName, ScriptPath));
        script.Should().Contain(start).And.Contain(end);
        script = script
            .Replace(start, $"{start}\nUPDATE Documents SET TenantId = {abandoned} ORDER BY Id LIMIT 1;")
            .Replace(end, $"SELECT CONCAT('quedan ', COUNT(*)) FROM Documents WHERE TenantId = {abandoned};\n{end}");

        var result = await factory.RunSqlScriptAsync(options + script);

        result.ExitCode.Should().Be(0, result.Stderr);
        result.Stdout.Should().Contain("no se ha cambiado nada")
            .And.Contain(announced)
            .And.Contain($"quedan {documentsLeft}");
    }
}
