using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// Que abrir una tarea no cueste más por tener responsables y checklist.
///
/// EF unía las dos colecciones a la misma consulta varias veces y las filas se multiplicaban: con
/// tres responsables y veinte puntos eran 648.000 y casi un minuto. Ninguna prueba lo veía porque
/// todas trabajan con tareas de un responsable y dos o tres puntos.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class TaskReadCostFlowTests(CrmApiFactory factory)
{
    private const int People = 5;
    private const int Points = 30;

    [Fact]
    public async Task A_task_with_several_assignees_and_a_long_checklist_opens_quickly()
    {
        var login = await factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { Email = "admin@acme.com", Password = "admin123" });
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString()!;
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", token);

        var users = await client.GetFromJsonAsync<JsonElement>("/api/v1/users/tenant");
        var assigneeIds = users.EnumerateArray().Take(People).Select(u => u.GetProperty("id").GetGuid()).ToList();
        assigneeIds.Should().HaveCount(People);

        var projectId = await TestProjects.CreateAsync(client);
        var created = await client.PostAsJsonAsync("/api/v1/tasks", new
        {
            projectId,
            title = "Tarea con mucha gente",
            description = "creada por las pruebas de integración",
            assigneeId = assigneeIds[0],
            estimatedHours = 1m,
            dueDate = "2026-12-01"
        });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        foreach (var userId in assigneeIds.Skip(1))
            (await client.PostAsJsonAsync($"/api/v1/tasks/{id}/assignees", new { userId })).EnsureSuccessStatusCode();
        for (var i = 0; i < Points; i++)
            (await client.PostAsJsonAsync($"/api/v1/tasks/{id}/checklist", new { text = $"Punto {i}" }))
                .EnsureSuccessStatusCode();

        // Con el producto de las uniones esto son minutos; sin él, milisegundos. El margen es para
        // una máquina de CI cargada, no para el código.
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var detail = await client.GetFromJsonAsync<JsonElement>($"/api/v1/tasks/{id}", limit.Token);
        var list = await client.GetFromJsonAsync<JsonElement>($"/api/v1/tasks?projectId={projectId}", limit.Token);

        foreach (var task in new[] { detail, list.GetProperty("items").EnumerateArray().Single() })
        {
            task.GetProperty("assignees").EnumerateArray().Select(a => a.GetGuid())
                .Should().BeEquivalentTo(assigneeIds);
            task.GetProperty("checklistTotal").GetInt32().Should().Be(Points);
        }
    }
}
