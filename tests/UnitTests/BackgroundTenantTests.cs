using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Authorization;
using BuildingBlocks.Application.Behaviors;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using Xunit;

namespace UnitTests;

/// <summary>
/// La autorización de un trabajo de segundo plano. Es una puerta sin persona detrás, así que lo que
/// importa probar es cuándo sigue cerrada.
/// </summary>
public sealed class BackgroundTenantTests
{
    public sealed record SampleCommand(Guid TenantId) : IAuthorizeEntity
    {
        public string EntityType => "Task";
        public Guid EntityId => Guid.Empty;
        public string RequiredPermission => "Write";
    }

    private static readonly Guid Tenant = Guid.NewGuid();

    private static Task<string> SendAsync(BackgroundTenant background, Guid userId, Guid commandTenant)
    {
        var user = Substitute.For<IUserContext>();
        user.UserId.Returns(userId);
        user.TenantId.Returns(Tenant);

        // Sin configurar, el servicio de permisos contesta que no a todo.
        return new AuthorizationBehavior<SampleCommand, string>(
                Substitute.For<IEntityPermissionService>(), user, background,
                NullLogger<AuthorizationBehavior<SampleCommand, string>>.Instance)
            .Handle(new SampleCommand(commandTenant), _ => Task.FromResult("hecho"), CancellationToken.None);
    }

    private static BackgroundTenant WorkingFor(Guid tenant)
    {
        var background = new BackgroundTenant();
        background.Set(tenant);
        return background;
    }

    [Fact]
    public async Task A_background_job_can_act_on_its_own_organisation()
        => (await SendAsync(WorkingFor(Tenant), Guid.Empty, Tenant)).Should().Be("hecho");

    [Fact]
    public async Task But_not_on_another_one()
        => await FluentActions.Awaiting(() => SendAsync(WorkingFor(Tenant), Guid.Empty, Guid.NewGuid()))
            .Should().ThrowAsync<UnauthorizedAccessException>();

    [Fact]
    public async Task Without_declaring_one_an_anonymous_request_is_still_rejected()
        => await FluentActions.Awaiting(() => SendAsync(new BackgroundTenant(), Guid.Empty, Tenant))
            .Should().ThrowAsync<UnauthorizedAccessException>();

    [Fact]
    public async Task A_person_is_always_checked_against_their_permissions()
        => await FluentActions.Awaiting(() => SendAsync(WorkingFor(Tenant), Guid.NewGuid(), Tenant))
            .Should().ThrowAsync<UnauthorizedAccessException>();

    [Fact]
    public void The_organisation_cannot_be_empty_or_change()
    {
        FluentActions.Invoking(() => new BackgroundTenant().Set(Guid.Empty)).Should().Throw<ArgumentException>();
        FluentActions.Invoking(() => WorkingFor(Tenant).Set(Guid.NewGuid())).Should().Throw<InvalidOperationException>();
    }
}
