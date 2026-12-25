using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// Lo de los demás no se toca. Equipos, automatizaciones, campos, eventos, informes y mensajes sólo
/// pedían haber iniciado sesión: un invitado de fuera los cambiaba y los borraba.
///
/// Cada prueba comprueba también que quien debe poder, puede: cerrar de más se nota igual.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class OthersContentFlowTests(CrmApiFactory factory)
{
    private Task<HttpClient> AdminAsync() => TestUsers.AdminAsync(factory);
    private Task<HttpClient> AsAsync(HttpClient admin, string role) => TestUsers.CreateAsync(factory, admin, role);

    private static async Task<Guid> CreatedIdAsync(HttpResponseMessage response)
    {
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.ValueKind == JsonValueKind.String ? body.GetGuid() : body.GetProperty("id").GetGuid();
    }

    /// <summary>Quien no ve algo tampoco se entera de que existe: la API contesta que no lo encuentra.</summary>
    private static async Task ShouldNotExistFor(Task<HttpResponseMessage> request)
        => (await request).StatusCode.Should().BeOneOf(HttpStatusCode.NotFound, HttpStatusCode.BadRequest, HttpStatusCode.Forbidden);

    private static async Task ShouldBeForbidden(Task<HttpResponseMessage> request)
        => (await request).StatusCode.Should().Be(HttpStatusCode.Forbidden);

    private static async Task ShouldWork(Task<HttpResponseMessage> request)
    {
        var response = await request;
        response.IsSuccessStatusCode.Should().BeTrue($"{(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
    }

    private static object Team(string name) => new { Name = name, Description = "", MemberIds = Array.Empty<Guid>() };

    [Fact]
    public async Task A_guest_cannot_create_change_or_delete_teams()
    {
        var admin = await AdminAsync();
        var guest = await AsAsync(admin, "Guest");
        var id = await CreatedIdAsync(await admin.PostAsJsonAsync("/api/v1/teams/", Team("Ventas")));

        await ShouldBeForbidden(guest.PostAsJsonAsync("/api/v1/teams/", Team("Colado")));
        await ShouldBeForbidden(guest.PutAsJsonAsync($"/api/v1/teams/{id}", Team("Cambiado")));
        await ShouldBeForbidden(guest.DeleteAsync($"/api/v1/teams/{id}"));
        await ShouldWork(guest.GetAsync($"/api/v1/teams/{id}"));
        await ShouldWork(admin.DeleteAsync($"/api/v1/teams/{id}"));
    }

    [Fact]
    public async Task A_member_creates_and_edits_teams_but_does_not_delete_them()
    {
        var admin = await AdminAsync();
        var member = await AsAsync(admin, "Member");
        var id = await CreatedIdAsync(await member.PostAsJsonAsync("/api/v1/teams/", Team("Soporte")));

        await ShouldWork(member.PutAsJsonAsync($"/api/v1/teams/{id}", Team("Soporte 2")));
        await ShouldBeForbidden(member.DeleteAsync($"/api/v1/teams/{id}"));
    }

    [Theory]
    [InlineData("Guest")]
    [InlineData("Member")]
    public async Task Only_admins_configure_automations(string role)
    {
        var admin = await AdminAsync();
        var other = await AsAsync(admin, role);
        var rule = new
        {
            name = $"Regla {Guid.NewGuid()}",
            trigger = "TaskStatusChanged",
            conditions = new[] { new { field = "Status", @operator = "EqualTo", value = "Estado que no existe" } },
            actions = new[] { new { type = "ChangePriority", value = "Low" } }
        };
        var id = await CreatedIdAsync(await admin.PostAsJsonAsync("/api/v1/automations", rule));

        await ShouldBeForbidden(other.PostAsJsonAsync("/api/v1/automations", rule));
        await ShouldBeForbidden(other.PutAsJsonAsync($"/api/v1/automations/{id}", rule));
        await ShouldBeForbidden(other.PutAsJsonAsync($"/api/v1/automations/{id}/active", new { isActive = false }));
        await ShouldBeForbidden(other.DeleteAsync($"/api/v1/automations/{id}"));
        await ShouldWork(admin.DeleteAsync($"/api/v1/automations/{id}"));
    }

    [Theory]
    [InlineData("Guest")]
    [InlineData("Member")]
    public async Task Only_admins_define_custom_fields(string role)
    {
        var admin = await AdminAsync();
        var other = await AsAsync(admin, role);
        var field = new { name = $"Campo {Guid.NewGuid():N}"[..20], type = "Text", targetEntity = "Project", isRequired = false, position = 90 };
        var id = await CreatedIdAsync(await admin.PostAsJsonAsync("/api/v1/custom-fields", field));

        await ShouldBeForbidden(other.PostAsJsonAsync("/api/v1/custom-fields", field));
        await ShouldBeForbidden(other.PutAsJsonAsync($"/api/v1/custom-fields/{id}", field));
        await ShouldBeForbidden(other.DeleteAsync($"/api/v1/custom-fields/{id}"));
        await ShouldWork(admin.DeleteAsync($"/api/v1/custom-fields/{id}"));
    }

    [Fact]
    public async Task Only_the_organizer_or_an_admin_changes_an_event()
    {
        var admin = await AdminAsync();
        var organizer = await AsAsync(admin, "Guest");
        var other = await AsAsync(admin, "Member");
        // Festivo, que lo ve toda la organización: así lo que se prueba es el permiso y no la lectura.
        var data = new { Title = "Revisión", Type = "Holiday", StartTime = "2026-12-28T10:00:00Z", EndTime = "2026-12-28T11:00:00Z" };
        var url = $"/api/v1/calendar/events/{await CreatedIdAsync(await organizer.PostAsJsonAsync("/api/v1/calendar/events", data))}";

        HttpRequestMessage Reschedule() => new(HttpMethod.Patch,
            $"{url}/reschedule?newStartTime=2026-12-29T10:00:00Z&newEndTime=2026-12-29T11:00:00Z");

        await ShouldBeForbidden(other.PatchAsJsonAsync(url, data));
        await ShouldBeForbidden(other.SendAsync(Reschedule()));
        await ShouldBeForbidden(other.PutAsJsonAsync($"{url}/links", new { }));
        await ShouldBeForbidden(other.PostAsJsonAsync($"{url}/cancel", new { }));
        await ShouldBeForbidden(other.PostAsync($"{url}/reactivate", null));
        await ShouldBeForbidden(other.DeleteAsync(url));

        await ShouldWork(organizer.PatchAsJsonAsync(url, data));
        await ShouldWork(organizer.SendAsync(Reschedule()));
        await ShouldWork(organizer.PutAsJsonAsync($"{url}/links", new { }));
        await ShouldWork(organizer.DeleteAsync(url));

        await ShouldBeForbidden(other.PostAsync($"{url}/restore", null));
        await ShouldWork(admin.PostAsync($"{url}/restore", null));
    }

    [Fact]
    public async Task Only_its_author_or_an_admin_changes_a_report_and_its_schedules()
    {
        var admin = await AdminAsync();
        var author = await AsAsync(admin, "Member");
        var other = await AsAsync(admin, "Guest");
        var url = $"/api/v1/reports/{await CreatedIdAsync(await author.PostAsJsonAsync("/api/v1/reports", new { Name = "Informe propio", Type = "TaskSummary", Format = "Pdf" }))}";
        var definition = new { dataSource = "Tasks", groupBy = "status", measure = "count", visualization = "table", filters = Array.Empty<object>() };

        await ShouldNotExistFor(other.PutAsJsonAsync($"{url}/definition", definition));
        await ShouldNotExistFor(other.PutAsJsonAsync($"{url}/tags", new { TagIds = Array.Empty<Guid>() }));
        await ShouldWork(author.PutAsJsonAsync($"{url}/tags", new { TagIds = Array.Empty<Guid>() }));

        var schedule = $"/api/v1/schedules/{await CreatedIdAsync(await author.PostAsJsonAsync($"{url}/schedules", new { Frequency = "Daily", Format = "Pdf", Time = "08:00" }))}";
        await ShouldNotExistFor(other.PatchAsJsonAsync(schedule, new { IsActive = false }));
        await ShouldNotExistFor(other.DeleteAsync(schedule));
        await ShouldWork(author.PatchAsJsonAsync(schedule, new { IsActive = false }));
        await ShouldWork(admin.DeleteAsync(schedule));
    }

    [Fact]
    public async Task Only_its_author_or_an_admin_deletes_a_chat_message()
    {
        var admin = await AdminAsync();
        var author = await AsAsync(admin, "Member");
        var other = await AsAsync(admin, "Guest");
        var channel = await CreatedIdAsync(await admin.PostAsJsonAsync("/api/v1/channels", new { name = "#ajenos", type = "Channel" }));

        async Task<string> MessageAsync() =>
            $"/api/v1/channels/messages/{await CreatedIdAsync(await author.PostAsJsonAsync($"/api/v1/channels/{channel}/messages", new { content = "Hola" }))}";

        var first = await MessageAsync();
        var second = await MessageAsync();

        await ShouldNotExistFor(other.DeleteAsync(first));
        await ShouldWork(author.DeleteAsync(first));
        await ShouldWork(admin.DeleteAsync(second));
    }

    /// <summary>El formulario ofrecía el rol y la API lo rechazaba.</summary>
    [Fact]
    public async Task An_admin_creates_and_edits_a_guest()
    {
        var admin = await AdminAsync();
        var email = $"invitada.{Guid.NewGuid():N}@external.com";
        var id = await CreatedIdAsync(await admin.PostAsJsonAsync("/api/v1/users", new { Name = "Invitada", Email = email, Password = "Miembro2026!x", Role = "Guest" }));

        await ShouldWork(admin.PutAsJsonAsync($"/api/v1/users/{id}", new { Name = "Invitada corregida", Email = email, Role = "Guest" }));
    }
}
