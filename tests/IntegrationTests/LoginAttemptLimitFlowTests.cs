using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace IntegrationTests;

/// <summary>
/// El inicio de sesión corta tras varias contraseñas erróneas. Había una política escrita para ello
/// y ningún endpoint la usaba: 25 fallos seguidos respondían 401 y la buena entraba a la 26.
/// </summary>
[Collection(ApiCollection.Name)]
public sealed class LoginAttemptLimitFlowTests(CrmApiFactory factory)
{
    private const string Password = "Miembro2026!x";

    private Task<HttpResponseMessage> LoginAsync(string email, string password, string? clientAddress = null)
        => factory.CreateClient().PostAsJsonAsync("/api/v1/auth/login",
            new { Email = email, Password = password, ClientAddress = clientAddress });

    private async Task<string> AMemberAsync(string alias)
    {
        var admin = await TestUsers.AdminAsync(factory);
        var email = $"{alias}.{Guid.NewGuid():N}@acme.com";
        (await admin.PostAsJsonAsync("/api/v1/users", new { Name = "Persona", Email = email, Password, Role = "Member" }))
            .StatusCode.Should().Be(HttpStatusCode.Created);
        return email;
    }

    [Fact]
    public async Task Ten_wrong_passwords_close_the_account_for_a_while_but_not_the_others()
    {
        var target = await AMemberAsync("victima");
        var colleague = await AMemberAsync("companera");

        for (var i = 0; i < 10; i++)
            (await LoginAsync(target, "incorrecta")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        (await LoginAsync(target, Password)).StatusCode.Should().Be(HttpStatusCode.TooManyRequests,
            "si la buena entrara, seguir probando serviría de algo");
        (await LoginAsync(colleague, Password)).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    /// <summary>
    /// La dirección la pone el servidor, y las variantes del mismo correo son la misma cuenta: la
    /// base no distingue acentos.
    /// </summary>
    [Fact]
    public async Task Changing_the_claimed_address_or_the_accents_does_not_give_more_attempts()
    {
        var target = await AMemberAsync("victima");
        var variant = target.Replace("victima", "víctima");

        for (var i = 0; i < 10; i++)
            await LoginAsync(i % 2 == 0 ? target : variant, "incorrecta", $"10.0.0.{i}");

        (await LoginAsync(target, Password, "10.0.0.99")).StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
    }
}
