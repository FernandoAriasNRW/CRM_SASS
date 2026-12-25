using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ApiHost.Services;
using Automations.Domain.Entities;
using Automations.Domain.ValueObjects;
using Automations.Infrastructure.Persistence;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// Que el vigilante de vencimientos <b>ejecuta</b> las reglas, no sólo que se pueden guardar.
///
/// Nace de un fallo que ninguna prueba veía: el vigilante no tiene petición, el filtro de inquilino
/// le escondía todas las reglas y «Vence pronto» no se ejecutó nunca, sin error ni registro.
///
/// Toda regla va acotada a un proyecto propio por lo que explica
/// <see cref="TimeBasedAutomationsFlowTests"/>: el inquilino se comparte con las demás pruebas.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class DueDateWatcherFlowTests(CrmApiFactory factory)
{
    private const string MemberPassword = "Miembro2026!x";

    private async Task<HttpClient> LoginAsync(string email = "admin@acme.com", string password = "admin123")
    {
        var login = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { Email = email, Password = password });
        login.EnsureSuccessStatusCode();
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString()!;

        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", token);
        return client;
    }

    /// <summary>Una revisión del vigilante de verdad, el que registra el host.</summary>
    private Task CheckAsync() =>
        factory.Services.GetServices<IHostedService>().OfType<DueDateWatcher>().Single().CheckAsync();

    private static async Task<Guid> DefineAsync(
        HttpClient client, Guid projectId, int daysOrLess, string actionType, string actionValue)
    {
        var response = await client.PostAsJsonAsync("/api/v1/automations", new
        {
            name = $"Vence pronto {Guid.NewGuid():N}",
            trigger = "TaskDueSoon",
            conditions = new object[]
            {
                new { field = "ProjectId", @operator = "EqualTo", value = projectId.ToString() },
                new { field = "DaysUntilDue", @operator = "LessOrEqual", value = daysOrLess.ToString() },
            },
            actions = new object[] { new { type = actionType, value = actionValue } },
        });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private static async Task<Guid> CreateTaskAsync(HttpClient client, Guid projectId, int dueInDays, Guid assignee = default)
    {
        var response = await client.PostAsJsonAsync("/api/v1/tasks", new
        {
            projectId,
            title = "Tarea que vence",
            description = "Creada por las pruebas del vigilante",
            assigneeId = assignee,
            estimatedHours = 1,
            dueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(dueInDays)),
        });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    /// <summary>
    /// Se mira en la base y no en la API: el historial de una regla enseña sólo sus últimas
    /// ejecuciones, y el vigilante la pasa por las tareas de todas las demás pruebas.
    /// </summary>
    private async Task<List<string>> OutcomesAsync(Guid ruleId, Guid taskId)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AutomationsDbContext>().Executions
            .IgnoreQueryFilters()
            .Where(e => e.RuleId == ruleId && e.EntityId == taskId)
            .Select(e => e.Outcome)
            .ToListAsync();
    }

    private static async Task<string?> PriorityAsync(HttpClient client, Guid taskId)
        => (await client.GetFromJsonAsync<JsonElement>($"/api/v1/tasks/{taskId}")).GetProperty("priority").GetString();

    [Fact]
    public async Task A_task_about_to_be_due_gets_the_action_once_a_day()
    {
        var client = await LoginAsync();
        var project = await TestProjects.CreateAsync(client);
        var task = await CreateTaskAsync(client, project, dueInDays: 1);
        var rule = await DefineAsync(client, project, 2, "ChangePriority", "Urgent");

        await CheckAsync();

        (await PriorityAsync(client, task)).Should().Be("Urgent", "la regla cambia la prioridad y nadie más la ha tocado");
        (await OutcomesAsync(rule, task)).Should().Equal("Applied");

        // El trabajo corre cada hora: la segunda vuelta del mismo día no puede repetirla.
        await CheckAsync();
        (await OutcomesAsync(rule, task)).Should().Equal("Applied");
    }

    [Fact]
    public async Task The_assignee_is_told_once()
    {
        var admin = await LoginAsync();
        var email = $"vence.{Guid.NewGuid():N}@acme.com";
        var created = await admin.PostAsJsonAsync("/api/v1/users", new { Name = "Vera", Email = email, Password = MemberPassword, Role = "Member" });
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        var vera = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        var project = await TestProjects.CreateAsync(admin);
        var task = await CreateTaskAsync(admin, project, dueInDays: 1, assignee: vera);
        await DefineAsync(admin, project, 2, "Notify", ActionTypes.AssigneeRecipient);

        await CheckAsync();
        await CheckAsync();

        var received = (await (await LoginAsync(email, MemberPassword)).GetFromJsonAsync<JsonElement>("/api/v1/notifications?pageSize=200"))
            .GetProperty("items").EnumerateArray()
            .Where(n => n.GetProperty("entityId").ValueKind == JsonValueKind.String && n.GetProperty("entityId").GetGuid() == task)
            .Count(n => n.GetProperty("kind").GetString() == "task.due_soon");
        received.Should().Be(1);
    }

    /// <summary>
    /// Una fila por revisión serían 24 al día por tarea y regla, y taparían en el historial las que
    /// sí se aplicaron.
    /// </summary>
    [Fact]
    public async Task Not_meeting_the_conditions_or_failing_is_recorded_once_a_day()
    {
        var client = await LoginAsync();
        var project = await TestProjects.CreateAsync(client);
        var task = await CreateTaskAsync(client, project, dueInDays: 10);
        var tooSoon = await DefineAsync(client, project, 2, "ChangePriority", "Urgent");
        var withoutAssignee = await DefineAsync(client, project, 15, "Notify", ActionTypes.AssigneeRecipient);

        await CheckAsync();
        await CheckAsync();

        (await OutcomesAsync(tooSoon, task)).Should().Equal("ConditionsNotMet");
        (await OutcomesAsync(withoutAssignee, task)).Should().Equal("Failed");
        (await PriorityAsync(client, task)).Should().Be("Normal");
    }

    [Fact]
    public async Task Trashed_and_archived_tasks_are_left_alone()
    {
        var client = await LoginAsync();
        var project = await TestProjects.CreateAsync(client);
        var trashed = await CreateTaskAsync(client, project, dueInDays: 1);
        var archived = await CreateTaskAsync(client, project, dueInDays: 1);
        (await client.DeleteAsync($"/api/v1/tasks/{trashed}")).EnsureSuccessStatusCode();
        (await client.PostAsync($"/api/v1/tasks/{archived}/archive", null)).EnsureSuccessStatusCode();
        var rule = await DefineAsync(client, project, 2, "ChangePriority", "Urgent");

        await CheckAsync();

        (await OutcomesAsync(rule, trashed)).Should().BeEmpty();
        (await OutcomesAsync(rule, archived)).Should().BeEmpty();
    }

    /// <summary>El vigilante recorre todas las organizaciones, así que aquí es donde podrían cruzarse.</summary>
    [Fact]
    public async Task A_rule_of_another_organisation_does_not_touch_the_task()
    {
        var client = await LoginAsync();
        var project = await TestProjects.CreateAsync(client);
        var task = await CreateTaskAsync(client, project, dueInDays: 1);

        var foreign = AutomationRule.Create(
            Guid.NewGuid(), "Regla ajena", TriggerTypes.TaskDueSoon,
            [new AutomationCondition(EventFields.ProjectId, ConditionOperators.EqualTo, project.ToString())],
            [new AutomationAction(ActionTypes.ChangePriority, "Urgent")]);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AutomationsDbContext>();
        db.Rules.Add(foreign);
        await db.SaveChangesAsync();

        await CheckAsync();

        (await PriorityAsync(client, task)).Should().Be("Normal");
        (await db.Executions.IgnoreQueryFilters().AnyAsync(e => e.RuleId == foreign.Id)).Should().BeFalse();
    }
}
