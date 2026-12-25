using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// Dos personas editando la misma página. Ganaba la última en guardar, y como cada guardado manda la
/// página entera, lo que hubiera escrito la otra desaparecía sin que ninguna lo supiera.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class PageVersionFlowTests(CrmApiFactory factory)
{
    private async Task<(HttpClient Client, Guid DocumentId, Guid PageId)> OpenPageAsync()
    {
        var login = await factory.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/login", new { Email = "admin@acme.com", Password = "admin123" });
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString()!;
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", token);

        var created = await client.PostAsJsonAsync("/api/v1/docs/", new { Title = "A cuatro manos", Description = "", Type = 1 });
        created.EnsureSuccessStatusCode();
        var documentId = Guid.Parse((await created.Content.ReadAsStringAsync()).Trim('"'));
        var page = await client.PostAsJsonAsync($"/api/v1/docs/{documentId}/pages", new { Title = "Acta" });
        page.EnsureSuccessStatusCode();
        return (client, documentId, Guid.Parse((await page.Content.ReadAsStringAsync()).Trim('"')));
    }

    private static Task<HttpResponseMessage> SaveAsync(HttpClient client, Guid pageId, string content, int? version)
        => client.PutAsJsonAsync($"/api/v1/docs/pages/{pageId}", new { Title = "Acta", Content = content, Version = version });

    private static async Task<(string Content, int Version)> ReadAsync(HttpClient client, Guid documentId, Guid pageId)
    {
        var pages = await client.GetFromJsonAsync<JsonElement>($"/api/v1/docs/{documentId}/pages");
        var page = pages.EnumerateArray().Single(p => p.GetProperty("id").GetGuid() == pageId);
        return (page.GetProperty("content").GetString()!, page.GetProperty("version").GetInt32());
    }

    [Fact]
    public async Task A_save_written_on_an_old_version_is_rejected_and_changes_nothing()
    {
        var (client, documentId, pageId) = await OpenPageAsync();
        var (_, version) = await ReadAsync(client, documentId, pageId);

        var first = await SaveAsync(client, pageId, "<p>Ana</p>", version);
        first.StatusCode.Should().Be(HttpStatusCode.OK);
        var next = (await first.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("version").GetInt32();

        var late = await SaveAsync(client, pageId, "<p>Luis</p>", version);
        late.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await late.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()
            .Should().Be("page-version-conflict");

        (await ReadAsync(client, documentId, pageId)).Should().Be(("<p>Ana</p>", next));
        (await SaveAsync(client, pageId, "<p>Ana y Luis</p>", next)).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Of_several_saves_at_the_same_time_only_one_gets_in()
    {
        var (client, documentId, pageId) = await OpenPageAsync();
        var (_, version) = await ReadAsync(client, documentId, pageId);

        var responses = await Task.WhenAll(
            Enumerable.Range(0, 8).Select(i => SaveAsync(client, pageId, $"<p>{i}</p>", version)));

        responses.Count(r => r.StatusCode == HttpStatusCode.OK).Should().Be(1);
        responses.Count(r => r.StatusCode == HttpStatusCode.Conflict).Should().Be(7);
        (await ReadAsync(client, documentId, pageId)).Version.Should().Be(version + 1);
    }

    /// <summary>Si la respuesta se pierde, el cliente reintenta lo mismo: no es un conflicto consigo mismo.</summary>
    [Fact]
    public async Task Repeating_a_save_that_did_arrive_is_not_a_conflict()
    {
        var (client, documentId, pageId) = await OpenPageAsync();
        var (_, version) = await ReadAsync(client, documentId, pageId);

        (await SaveAsync(client, pageId, "<p>Ana</p>", version)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await SaveAsync(client, pageId, "<p>Ana</p>", version)).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    /// <summary>Ni mover la página cambia su versión, ni quien no la manda deja de poder guardar.</summary>
    [Fact]
    public async Task Moving_the_page_is_not_editing_it_and_a_save_without_version_still_works()
    {
        var (client, documentId, pageId) = await OpenPageAsync();
        var (_, version) = await ReadAsync(client, documentId, pageId);

        (await client.PutAsJsonAsync($"/api/v1/docs/pages/{pageId}/move", new { ParentPageId = (Guid?)null, Order = 0 }))
            .EnsureSuccessStatusCode();
        (await SaveAsync(client, pageId, "<p>Ana</p>", version)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await SaveAsync(client, pageId, "<p>Integración</p>", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await ReadAsync(client, documentId, pageId)).Content.Should().Be("<p>Integración</p>");
    }
}
