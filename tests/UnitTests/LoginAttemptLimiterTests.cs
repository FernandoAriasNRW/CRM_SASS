using FluentAssertions;
using Identity.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace UnitTests;

public sealed class LoginAttemptLimiterTests
{
    private sealed class ManualClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 25, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private readonly ManualClock _clock = new();

    private LoginAttemptLimiter Limiter(int perAccount = 3, int perAddress = 100) => new(_clock,
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["LoginLimit:FailuresPerAccount"] = perAccount.ToString(),
            ["LoginLimit:FailuresPerAddress"] = perAddress.ToString(),
            ["LoginLimit:WindowMinutes"] = "5"
        }).Build());

    private static int Allowed(LoginAttemptLimiter limiter, int attempts, Func<int, string> account, string address = "1.1.1.1")
        => Enumerable.Range(0, attempts).Count(i => limiter.TryBegin(account(i), address));

    [Fact]
    public void Failures_beyond_the_limit_are_rejected_until_the_window_ends()
    {
        var limiter = Limiter();

        Allowed(limiter, 10, _ => "ana").Should().Be(3);

        _clock.Now += TimeSpan.FromMinutes(5);
        limiter.TryBegin("ana", "1.1.1.1").Should().BeTrue();
    }

    [Fact]
    public void Failing_from_elsewhere_does_not_lock_the_real_person_out()
    {
        var limiter = Limiter();
        Allowed(limiter, 10, _ => "ana", "6.6.6.6");

        limiter.TryBegin("ana", "1.1.1.1").Should().BeTrue();
        limiter.TryBegin("luis", "6.6.6.6").Should().BeTrue("la oficina comparte dirección");
    }

    [Fact]
    public void One_password_against_many_accounts_is_also_stopped()
        => Allowed(Limiter(perAddress: 5), 20, i => $"persona{i}").Should().Be(5);

    [Fact]
    public void Signing_in_never_uses_up_attempts()
    {
        var limiter = Limiter(perAddress: 5);

        for (var i = 0; i < 50; i++)
        {
            limiter.TryBegin("ana", "1.1.1.1").Should().BeTrue();
            limiter.Succeeded("ana", "1.1.1.1");
        }
    }

    /// <summary>Acertar en la cuenta propia no puede servir para seguir probando las ajenas.</summary>
    [Fact]
    public void Signing_in_to_ones_own_account_does_not_reset_the_address()
    {
        var limiter = Limiter(perAddress: 5);
        Allowed(limiter, 4, i => $"persona{i}");

        limiter.TryBegin("propia", "1.1.1.1").Should().BeTrue();
        limiter.Succeeded("propia", "1.1.1.1");

        Allowed(limiter, 10, i => $"otra{i}").Should().Be(1);
    }

    /// <summary>Mil peticiones a la vez no pueden pasar antes de que falle la primera.</summary>
    [Fact]
    public void A_burst_of_parallel_attempts_does_not_exceed_the_limit()
    {
        var limiter = Limiter();
        var allowed = 0;

        Parallel.For(0, 1000, _ =>
        {
            if (limiter.TryBegin("ana", "1.1.1.1")) Interlocked.Increment(ref allowed);
        });

        allowed.Should().Be(3);
    }
}
