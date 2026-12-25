using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace IntegrationTests;

/// <summary>Sesiones de personas con un rol concreto, creadas por la API como lo haría la pantalla.</summary>
internal static class TestUsers
{
    private const string Password = "Miembro2026!x";

    public static Task<HttpClient> AdminAsync(CrmApiFactory factory) => LoginAsync(factory, "admin@acme.com", "admin123");

    public static async Task<HttpClient> CreateAsync(CrmApiFactory factory, HttpClient admin, string role)
    {
        var email = $"{role.ToLowerInvariant()}.{Guid.NewGuid():N}@acme.com";
        var created = await admin.PostAsJsonAsync("/api/v1/users", new { Name = $"Prueba {role}", Email = email, Password, Role = role });
        created.StatusCode.Should().Be(HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
        return await LoginAsync(factory, email, Password);
    }

    private static async Task<HttpClient> LoginAsync(CrmApiFactory factory, string email, string password)
    {
        var login = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login", new { Email = email, Password = password });
        login.StatusCode.Should().Be(HttpStatusCode.OK, await login.Content.ReadAsStringAsync());

        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer",
            (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString()!);
        return client;
    }
}
