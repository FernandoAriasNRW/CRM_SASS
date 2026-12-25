using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Identity.Domain.Entities;
using Identity.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// La lectura está cerrada por defecto: cada persona ve lo suyo y lo compartido, y quien administra
/// lo ve todo.
///
/// Antes bastaba con ser de la organización: un invitado leía cualquier tarea, ticket, proyecto o
/// documento, y ponerle «Sin acceso» no cambiaba nada.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class ClosedReadingFlowTests(CrmApiFactory factory)
{
    private sealed record Person(HttpClient Client, Guid Id);

    private sealed record Item(string Type, string Url, string ListUrl, Guid Id);

    private async Task<Person> PersonAsync(HttpClient admin, string role)
    {
        var client = await TestUsers.CreateAsync(factory, admin, role);
        return new Person(client, await IdOfAsync(client));
    }

    private static async Task<Guid> IdOfAsync(HttpClient client)
        => (await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/users/me")).GetProperty("id").GetGuid();

    private static async Task<Guid> CreatedIdAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue(body);
        var json = JsonSerializer.Deserialize<JsonElement>(body);
        return json.ValueKind == JsonValueKind.String ? json.GetGuid() : json.GetProperty("id").GetGuid();
    }

    private static async Task<Guid> TaskAsync(HttpClient client, Guid projectId, Guid? assigneeId = null, Guid? parentTaskId = null)
        => await CreatedIdAsync(await client.PostAsJsonAsync("/api/v1/tasks", new
        {
            projectId,
            title = "Reservada " + Guid.NewGuid().ToString("N")[..8],
            description = "",
            assigneeId = assigneeId ?? Guid.Empty,
            estimatedHours = 1m,
            dueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(7)),
            parentTaskId,
        }));

    private static async Task<Guid> TicketAsync(HttpClient client)
        => await CreatedIdAsync(await client.PostAsJsonAsync("/api/v1/tickets",
            new { Title = "Reservado " + Guid.NewGuid().ToString("N")[..8], Description = "", Priority = "Medium" }));

    private static async Task<Guid> DocumentAsync(HttpClient client, Guid? projectId = null)
        => await CreatedIdAsync(await client.PostAsJsonAsync("/api/v1/docs/",
            new { Title = "Reservado " + Guid.NewGuid().ToString("N")[..8], Description = "", Type = 1, ProjectId = projectId }));

    /// <summary>Uno de cada, de quien los crea.</summary>
    private static async Task<List<Item>> OneOfEachAsync(HttpClient owner)
    {
        var project = await TestProjects.CreateAsync(owner);
        var task = await TaskAsync(owner, project);
        var ticket = await TicketAsync(owner);
        var document = await DocumentAsync(owner);

        return
        [
            new("Project", $"/api/v1/projects/{project}", "/api/v1/projects?pageSize=200", project),
            new("Task", $"/api/v1/tasks/{task}", "/api/v1/tasks?pageSize=200", task),
            new("Ticket", $"/api/v1/tickets/{ticket}", "/api/v1/tickets?pageSize=200", ticket),
            new("Document", $"/api/v1/docs/{document}/export", "/api/v1/docs/", document),
        ];
    }

    private static async Task<bool> ListsAsync(HttpClient client, Item item)
    {
        var body = await client.GetFromJsonAsync<JsonElement>(item.ListUrl);
        var items = body.ValueKind == JsonValueKind.Array ? body : body.GetProperty("items");
        return items.EnumerateArray().Any(i => i.GetProperty("id").GetGuid() == item.Id);
    }

    private static async Task ShouldSeeAsync(HttpClient client, Item item, string because)
    {
        (await client.GetAsync(item.Url)).StatusCode.Should().Be(HttpStatusCode.OK, $"{item.Type}: {because}");
        (await ListsAsync(client, item)).Should().BeTrue($"{item.Type} en la lista: {because}");
    }

    private static async Task ShouldNotSeeAsync(HttpClient client, Item item, string because)
    {
        (await client.GetAsync(item.Url)).IsSuccessStatusCode.Should().BeFalse($"{item.Type}: {because}");
        (await ListsAsync(client, item)).Should().BeFalse($"{item.Type} en la lista: {because}");
    }

    private static async Task ShareAsync(HttpClient client, string type, Guid id, Guid withUserId, string level = "View")
        => (await client.PutAsJsonAsync($"/api/v1/sharing/{type}/{id}/{withUserId}", new { Level = level }))
            .StatusCode.Should().Be(HttpStatusCode.NoContent);

    private async Task GrantAsync(HttpClient admin, Guid userId, string type, Guid entityId, string level)
    {
        var tenantId = (await admin.GetFromJsonAsync<JsonElement>("/api/v1/auth/users/me")).GetProperty("tenantId").GetGuid();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();
        db.EntityPermissions.Add(EntityPermission.CreateForUser(tenantId, userId, type, entityId, level));
        await db.SaveChangesAsync();
    }

    [Theory]
    [InlineData("Member")]
    [InlineData("Guest")]
    public async Task Others_work_is_not_seen_until_it_is_shared(string role)
    {
        var admin = await TestUsers.AdminAsync(factory);
        var owner = await PersonAsync(admin, "Member");
        var other = await PersonAsync(admin, role);

        foreach (var item in await OneOfEachAsync(owner.Client))
        {
            await ShouldSeeAsync(owner.Client, item, "es suyo");
            await ShouldSeeAsync(admin, item, "quien administra lo ve todo");
            await ShouldNotSeeAsync(other.Client, item, "no es suyo ni se lo han compartido");

            await ShareAsync(owner.Client, item.Type, item.Id, other.Id);
            await ShouldSeeAsync(other.Client, item, "se lo han compartido");

            (await owner.Client.DeleteAsync($"/api/v1/sharing/{item.Type}/{item.Id}/{other.Id}"))
                .StatusCode.Should().Be(HttpStatusCode.NoContent, "quien comparte puede retirarlo");
            await ShouldNotSeeAsync(other.Client, item, "se lo han retirado");
        }
    }

    [Fact]
    public async Task What_is_not_seen_cannot_be_changed_commented_or_shared()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var owner = await PersonAsync(admin, "Member");
        var other = await PersonAsync(admin, "Member");
        var items = await OneOfEachAsync(owner.Client);

        foreach (var item in items)
        {
            (await other.Client.PutAsJsonAsync($"/api/v1/sharing/{item.Type}/{item.Id}/{other.Id}", new { Level = "View" }))
                .StatusCode.Should().Be(HttpStatusCode.Forbidden, $"{item.Type}: saber el identificador no basta para dárselo a uno mismo");
            (await other.Client.GetAsync($"/api/v1/sharing/{item.Type}/{item.Id}"))
                .StatusCode.Should().Be(HttpStatusCode.Forbidden, $"{item.Type}: tampoco se ve con quién está compartido");
        }

        foreach (var item in items.Where(i => i.Type != "Document"))
        {
            (await other.Client.GetAsync($"/api/v1/comments/{item.Type}/{item.Id}"))
                .StatusCode.Should().Be(HttpStatusCode.Forbidden, $"{item.Type}: el hilo es parte del elemento");
            (await other.Client.PostAsJsonAsync($"/api/v1/comments/{item.Type}/{item.Id}", new { Text = "hola" }))
                .StatusCode.Should().Be(HttpStatusCode.Forbidden, item.Type);
            (await other.Client.GetAsync($"/api/v1/custom-fields/values/{item.Type}/{item.Id}"))
                .StatusCode.Should().Be(HttpStatusCode.Forbidden, $"{item.Type}: sus campos también");
        }

        var task = items.Single(i => i.Type == "Task");
        (await other.Client.PatchAsJsonAsync(task.Url, new { status = "Done" })).IsSuccessStatusCode.Should().BeFalse();
        (await owner.Client.GetFromJsonAsync<JsonElement>(task.Url)).GetProperty("status").GetString().Should().Be("To Do");

        var ticket = items.Single(i => i.Type == "Ticket");
        var attachments = await other.Client.GetAsync($"{ticket.Url}/attachments");
        if (attachments.IsSuccessStatusCode)
            (await attachments.Content.ReadFromJsonAsync<JsonElement>()).GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task An_assignee_sees_the_task_but_not_the_rest_of_the_project()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var owner = await PersonAsync(admin, "Member");
        var assignee = await PersonAsync(admin, "Member");

        var projectId = await TestProjects.CreateAsync(owner.Client);
        var assigned = await TaskAsync(owner.Client, projectId, assignee.Id);
        var unrelated = await TaskAsync(owner.Client, projectId);

        (await assignee.Client.GetAsync($"/api/v1/tasks/{assigned}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await assignee.Client.GetAsync($"/api/v1/tasks/{unrelated}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await assignee.Client.GetAsync($"/api/v1/projects/{projectId}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Sharing_a_project_shares_what_hangs_from_it()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var owner = await PersonAsync(admin, "Member");
        var guest = await PersonAsync(admin, "Guest");

        var projectId = await TestProjects.CreateAsync(owner.Client);
        var taskId = await TaskAsync(owner.Client, projectId);
        var documentId = await DocumentAsync(owner.Client, projectId);

        (await guest.Client.GetAsync($"/api/v1/tasks/{taskId}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        await ShareAsync(owner.Client, "Project", projectId, guest.Id);

        (await guest.Client.GetAsync($"/api/v1/tasks/{taskId}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await guest.Client.GetAsync($"/api/v1/docs/{documentId}/pages")).StatusCode.Should().Be(HttpStatusCode.OK);

        await ShareAsync(owner.Client, "Task", taskId, guest.Id, "View");
        (await guest.Client.PatchAsJsonAsync($"/api/v1/tasks/{taskId}", new { status = "Done" }))
            .StatusCode.Should().Be(HttpStatusCode.Forbidden, "compartida para ver, no para cambiar");
        (await guest.Client.PostAsync($"/api/v1/tasks/{taskId}/archive", null))
            .StatusCode.Should().Be(HttpStatusCode.Forbidden, "archivar también es cambiarla");
    }

    [Fact]
    public async Task Whoever_has_a_task_sees_the_subtasks_others_add_to_it()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var assignee = await PersonAsync(admin, "Member");

        var projectId = await TestProjects.CreateAsync(admin);
        var parentId = await TaskAsync(admin, projectId, assignee.Id);
        var subtaskId = await TaskAsync(admin, projectId, parentTaskId: parentId);

        var subtasks = await assignee.Client.GetFromJsonAsync<JsonElement>($"/api/v1/tasks/{parentId}/subtasks");
        subtasks.GetProperty("items").EnumerateArray().Select(t => t.GetProperty("id").GetGuid())
            .Should().Equal(subtaskId);
    }

    /// <summary>«Sin acceso» se guardaba y no cerraba nada.</summary>
    [Fact]
    public async Task No_access_closes_even_what_the_role_or_ownership_would_open()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var person = await PersonAsync(admin, "Member");
        var items = await OneOfEachAsync(person.Client);

        foreach (var item in items)
        {
            await ShouldSeeAsync(person.Client, item, "es suyo");
            await GrantAsync(admin, person.Id, item.Type, item.Id, "None");
            await ShouldNotSeeAsync(person.Client, item, "tiene «Sin acceso» a este elemento");
        }

        var restricted = await PersonAsync(admin, "Member");
        var own = await TicketAsync(restricted.Client);
        await GrantAsync(admin, restricted.Id, "Ticket", Guid.Empty, "None");
        (await restricted.Client.GetAsync($"/api/v1/tickets/{own}"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound, "«Sin acceso» a los tickets los cierra todos");
    }

    [Fact]
    public async Task A_team_sees_the_tickets_and_documents_assigned_to_it()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var member = await PersonAsync(admin, "Member");
        var outsider = await PersonAsync(admin, "Member");

        var teamId = await CreatedIdAsync(await admin.PostAsJsonAsync("/api/v1/teams",
            new { Name = "Equipo " + Guid.NewGuid().ToString("N")[..8], Description = "", MemberIds = new[] { member.Id } }));
        var documentId = await CreatedIdAsync(await admin.PostAsJsonAsync("/api/v1/docs/",
            new { Title = "Del equipo", Description = "", Type = 1, TeamId = teamId }));

        (await member.Client.GetAsync($"/api/v1/docs/{documentId}/pages")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await outsider.Client.GetAsync($"/api/v1/docs/{documentId}/pages")).IsSuccessStatusCode.Should().BeFalse();
    }

    [Fact]
    public async Task The_calendar_shows_my_events_and_the_holidays()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var other = await PersonAsync(admin, "Member");

        async Task<Guid> EventAsync(string type) => await CreatedIdAsync(await admin.PostAsJsonAsync("/api/v1/calendar/events", new
        {
            Title = $"{type} {Guid.NewGuid():N}"[..20],
            StartTime = DateTime.UtcNow.AddDays(3),
            EndTime = DateTime.UtcNow.AddDays(3).AddHours(1),
            Type = type,
        }));

        var meeting = await EventAsync("Meeting");
        var holiday = await EventAsync("Holiday");

        (await other.Client.GetAsync($"/api/v1/calendar/events/{meeting}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await other.Client.GetAsync($"/api/v1/calendar/events/{holiday}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await admin.GetAsync($"/api/v1/calendar/events/{meeting}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task The_dashboard_and_a_generated_export_count_only_what_i_see()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var person = await PersonAsync(admin, "Member");

        (await person.Client.GetFromJsonAsync<JsonElement>("/api/v1/reports/kpi"))
            .GetProperty("totalTasks").GetInt32().Should().Be(0, "no tiene ninguna tarea y la organización sí");

        var projectId = await TestProjects.CreateAsync(person.Client);
        var mine = await TaskAsync(person.Client, projectId);
        var title = (await person.Client.GetFromJsonAsync<JsonElement>($"/api/v1/tasks/{mine}")).GetProperty("title").GetString();

        var reportId = await CreatedIdAsync(await person.Client.PostAsJsonAsync("/api/v1/reports",
            new { Name = "Mis tareas", Type = "TaskSummary", Format = "Csv" }));
        var exportId = await CreatedIdAsync(await person.Client.PostAsync($"/api/v1/reports/{reportId}/export?format=Csv", null));

        HttpResponseMessage download;
        var deadline = DateTime.UtcNow.AddSeconds(40);
        do
        {
            await Task.Delay(500);
            download = await person.Client.GetAsync($"/api/v1/exports/{exportId}/download");
        } while (!download.IsSuccessStatusCode && DateTime.UtcNow < deadline);

        var rows = (await download.Content.ReadAsStringAsync()).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        rows.Where(r => r.Contains("To Do") || r.Contains("In Progress") || r.Contains("Done") || r.Contains("In Review"))
            .Should().ContainSingle("el fichero se genera en segundo plano y no puede llevar tareas de otros")
            .Which.Should().Contain(title);

        var stranger = await PersonAsync(admin, "Member");
        (await stranger.Client.GetAsync($"/api/v1/exports/{exportId}/download")).IsSuccessStatusCode.Should().BeFalse();
        (await stranger.Client.GetAsync($"/api/v1/reports/{reportId}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    /// <summary>
    /// Bloquear una tarea con otra comprueba que no se cierre un ciclo, también a través de una que
    /// no ve quien lo hace.
    /// </summary>
    [Fact]
    public async Task A_cycle_through_a_hidden_task_is_still_a_cycle()
    {
        var admin = await TestUsers.AdminAsync(factory);
        var person = await PersonAsync(admin, "Member");
        var projectId = await TestProjects.CreateAsync(admin);

        var first = await TaskAsync(admin, projectId, person.Id);
        var hidden = await TaskAsync(admin, projectId);
        var last = await TaskAsync(admin, projectId, person.Id);

        async Task<HttpResponseMessage> BlockAsync(HttpClient client, Guid task, Guid by)
            => await client.PostAsJsonAsync($"/api/v1/tasks/{task}/dependencies", new { DependsOnTaskId = by });

        (await BlockAsync(admin, first, hidden)).IsSuccessStatusCode.Should().BeTrue();
        (await BlockAsync(admin, hidden, last)).IsSuccessStatusCode.Should().BeTrue();
        (await BlockAsync(person.Client, last, first)).IsSuccessStatusCode.Should().BeFalse("cerraría un ciclo");

        var graph = await person.Client.GetFromJsonAsync<JsonElement>("/api/v1/tasks/dependencies");
        graph.EnumerateArray().Should().BeEmpty("ninguna de las dos dependencias une dos tareas que vea");
    }
}
