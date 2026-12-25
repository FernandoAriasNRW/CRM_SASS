using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// La API en inglés: con <c>Accept-Language: en</c>, que es lo que manda la pantalla en ese idioma,
/// lo que escribe la aplicación sale en inglés; sin nada, en español.
///
/// Lo que no se guarda —un error— se escribe en el idioma de quien pregunta. Lo que se guarda —un
/// aviso, una exportación pendiente— tiene que salir bien después, cuando ya no hay petición.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class LanguageFlowTests(CrmApiFactory factory)
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(20);

    private async Task<(HttpClient Client, string Token)> LoginAsync(
        string? language, string email = "admin@acme.com", string password = "admin123")
    {
        var login = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { Email = email, Password = password });
        login.EnsureSuccessStatusCode();
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString()!;

        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", token);
        if (language is not null) client.DefaultRequestHeaders.AcceptLanguage.ParseAdd(language);
        return (client, token);
    }

    [Theory]
    [InlineData("en", "The report does not exist")]
    [InlineData("en-US", "The report does not exist")]
    [InlineData("es", "El informe no existe")]
    [InlineData("fr", "El informe no existe")]
    [InlineData(null, "El informe no existe")]
    public async Task An_error_comes_in_the_language_of_whoever_asks(string? language, string expected)
    {
        var (client, _) = await LoginAsync(language);

        var response = await client.PostAsync($"/api/v1/reports/{Guid.NewGuid()}/export?format=Pdf", null);

        response.IsSuccessStatusCode.Should().BeFalse();
        (await response.Content.ReadFromJsonAsync<string>()).Should().Be(expected);
    }

    /// <summary>
    /// Los que salen como excepción los escribe otro sitio, por fuera de los endpoints: si el idioma
    /// se pusiera después del manejador de errores, éstos saldrían siempre en español.
    /// </summary>
    [Fact]
    public async Task A_validation_error_comes_in_English_with_its_fields()
    {
        var (client, _) = await LoginAsync("en");

        var response = await client.PostAsJsonAsync("/api/v1/users", new { Name = "", Email = "x", Password = "1", Role = "Otro" });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        problem.GetProperty("title").GetString().Should().Be("Validation error");
        problem.GetProperty("errors").EnumerateObject().SelectMany(e => e.Value.EnumerateArray()).Select(e => e.GetString())
            .Should().Contain("The role must be Admin, Member or Guest").And.Contain("Invalid email format");
    }

    /// <summary>El mismo aviso, cada uno en el suyo, y el texto que escribió una persona sin tocar.</summary>
    [Fact]
    public async Task A_stored_notification_is_read_in_each_language_and_pushed_in_that_of_the_screen()
    {
        var (admin, _) = await LoginAsync(null);
        var email = $"eva.{Guid.NewGuid():N}@acme.com";
        const string password = "Miembro2026!x";
        var created = await admin.PostAsJsonAsync("/api/v1/users", new { Name = "Eva", Email = email, Password = password, Role = "Member" });
        var evaId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var (english, token) = await LoginAsync("en", email, password);
        var (spanish, _) = await LoginAsync("es", email, password);

        await using var englishScreen = Connect(token, "&language=en");
        await using var spanishScreen = Connect(token, "");
        var inEnglish = NextSubject(englishScreen);
        var inSpanish = NextSubject(spanishScreen);
        await englishScreen.StartAsync();
        await spanishScreen.StartAsync();

        var task = await admin.PostAsJsonAsync("/api/v1/tasks", new
        {
            projectId = await TestProjects.CreateAsync(admin),
            title = "Por hacer",
            description = "Creada por las pruebas de idioma",
            assigneeId = evaId,
            estimatedHours = 1m,
            dueDate = "2026-12-01",
        });
        task.EnsureSuccessStatusCode();
        var taskId = (await task.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        (await inEnglish.WaitAsync(Patience)).Should().Be("You were assigned a task");
        (await inSpanish.WaitAsync(Patience)).Should().Be("Te han asignado una tarea");

        (await admin.PatchAsJsonAsync($"/api/v1/tasks/{taskId}", new { status = "In Progress" })).EnsureSuccessStatusCode();
        // El comentario dice lo mismo que un texto de la aplicación, y aun así es de quien lo escribió.
        (await admin.PostAsJsonAsync($"/api/v1/comments/Task/{taskId}", new { text = "Ticket no encontrado" })).EnsureSuccessStatusCode();

        (await BodiesAsync(english, taskId)).Should().BeEquivalentTo(
            "«Por hacer»", "“Por hacer” is now “In progress”.", "Ticket no encontrado");
        (await BodiesAsync(spanish, taskId)).Should().BeEquivalentTo(
            "«Por hacer»", "«Por hacer» ahora está en «En progreso».", "Ticket no encontrado");
    }

    /// <summary>
    /// El fichero se genera después, sin petición: el idioma viaja con el trabajo. Y pedir el mismo
    /// informe en los dos idiomas son dos ficheros, no uno repetido.
    /// </summary>
    [Fact]
    public async Task An_export_is_written_in_the_language_of_whoever_asked_for_it()
    {
        var (english, _) = await LoginAsync("en");
        var (spanish, _) = await LoginAsync(null);
        var report = await english.PostAsJsonAsync("/api/v1/reports", new { Name = $"Idioma {Guid.NewGuid():N}"[..30], Type = "KpiSummary", Format = "Csv" });
        var reportId = (await report.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        var inEnglish = await RequestExportAsync(english, reportId);
        var inSpanish = await RequestExportAsync(spanish, reportId);
        inSpanish.Should().NotBe(inEnglish);

        (await DownloadAsync(english, inEnglish)).Should().Contain("Completed tasks").And.NotContain("Tareas");
        (await DownloadAsync(spanish, inSpanish)).Should().Contain("Tareas terminadas").And.NotContain("tasks");
    }

    [Fact]
    public async Task The_report_builder_is_offered_in_English()
    {
        var (client, _) = await LoginAsync("en");

        var catalog = await client.GetFromJsonAsync<JsonElement>("/api/v1/reports/catalog");
        catalog.GetProperty("dataSources")[0].GetProperty("name").GetString().Should().Be("Tasks");
        catalog.GetProperty("visualizations").EnumerateArray().Select(v => v.GetProperty("name").GetString())
            .Should().Contain("Stacked bars");
    }

    private static async Task<Guid> RequestExportAsync(HttpClient client, Guid reportId)
    {
        var response = await client.PostAsync($"/api/v1/reports/{reportId}/export?format=Csv", null);
        response.StatusCode.Should().Be(HttpStatusCode.Accepted, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private static async Task<string> DownloadAsync(HttpClient client, Guid exportId)
    {
        var deadline = DateTime.UtcNow + Patience;
        while (DateTime.UtcNow < deadline)
        {
            var export = await client.GetFromJsonAsync<JsonElement>($"/api/v1/exports/{exportId}");
            if (export.GetProperty("status").GetString() == "Ready")
                return await client.GetStringAsync($"/api/v1/exports/{exportId}/download");
            await Task.Delay(500);
        }

        throw new TimeoutException($"La exportación {exportId} no terminó");
    }

    private static async Task<List<string?>> BodiesAsync(HttpClient client, Guid entityId)
        => (await client.GetFromJsonAsync<JsonElement>("/api/v1/notifications?pageSize=200"))
            .GetProperty("items").EnumerateArray()
            .Where(n => n.GetProperty("entityId").ValueKind == JsonValueKind.String && n.GetProperty("entityId").GetGuid() == entityId)
            .Select(n => n.GetProperty("body").GetString())
            .ToList();

    private static Task<string?> NextSubject(HubConnection connection)
    {
        var received = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
        connection.On<JsonElement>("notification_received", n => received.TrySetResult(n.GetProperty("subject").GetString()));
        return received.Task;
    }

    private HubConnection Connect(string token, string query)
        => new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, $"hubs/notifications?access_token={token}{query}"), options =>
            {
                options.Transports = HttpTransportType.WebSockets;
                options.SkipNegotiation = true;
                options.WebSocketFactory = async (context, cancellationToken) =>
                    await factory.Server.CreateWebSocketClient().ConnectAsync(context.Uri, cancellationToken);
            })
            .Build();
}
