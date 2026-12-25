using Identity.Application.Abstractions.Services;
using Microsoft.Extensions.Configuration;

namespace Identity.Infrastructure.Services;

/// <summary>
/// Límite de contraseñas erróneas, en memoria y por ventana fija.
///
/// Hay dos cuentas. La de <b>persona y dirección</b> frena a quien prueba contraseñas contra una
/// cuenta; lleva la dirección para que nadie pueda dejar fuera a otra persona fallando en su nombre
/// desde otro sitio. La de <b>dirección</b>, más holgada porque una oficina entera comparte una,
/// frena a quien prueba una contraseña contra muchas cuentas.
///
/// Con varias copias de la API cada una lleva su cuenta: el límite real se multiplica por ellas.
/// </summary>
public sealed class LoginAttemptLimiter(TimeProvider timeProvider, IConfiguration configuration) : ILoginAttemptLimiter
{
  private sealed class Window
  {
    public DateTimeOffset EndsAt { get; init; }
    public int Attempts { get; set; }
  }

  private readonly int _perAccount = configuration.GetValue("LoginLimit:FailuresPerAccount", 10);
  private readonly int _perAddress = configuration.GetValue("LoginLimit:FailuresPerAddress", 100);
  private readonly TimeSpan _length = TimeSpan.FromMinutes(configuration.GetValue("LoginLimit:WindowMinutes", 5));

  private readonly Lock _lock = new();
  private readonly Dictionary<string, Window> _windows = [];
  private DateTimeOffset _nextCleanup;

  public bool TryBegin(string account, string address)
  {
    lock (_lock)
    {
      var now = timeProvider.GetUtcNow();
      RemoveExpired(now);

      var byAccount = Current(AccountKey(account, address), now);
      var byAddress = Current(AddressKey(address), now);

      if (byAccount.Attempts >= _perAccount || byAddress.Attempts >= _perAddress)
        return false;

      byAccount.Attempts++;
      byAddress.Attempts++;
      return true;
    }
  }

  public void Succeeded(string account, string address)
  {
    lock (_lock)
    {
      _windows.Remove(AccountKey(account, address));

      // Sólo se devuelve este intento: si acertar en una cuenta propia pusiera a cero la dirección,
      // bastaría con hacerlo de vez en cuando para probar sin límite las demás.
      if (_windows.TryGetValue(AddressKey(address), out var byAddress) && byAddress.Attempts > 0)
        byAddress.Attempts--;
    }
  }

  private Window Current(string key, DateTimeOffset now)
  {
    if (_windows.TryGetValue(key, out var window) && window.EndsAt > now)
      return window;

    return _windows[key] = new Window { EndsAt = now + _length };
  }

  /// <summary>Una vez por ventana, para que las direcciones que no vuelven no se acumulen.</summary>
  private void RemoveExpired(DateTimeOffset now)
  {
    if (now < _nextCleanup) return;

    foreach (var key in _windows.Where(w => w.Value.EndsAt <= now).Select(w => w.Key).ToList())
      _windows.Remove(key);

    _nextCleanup = now + _length;
  }

  private static string AccountKey(string account, string address) => $"account:{address}|{account}";
  private static string AddressKey(string address) => $"address:{address}";
}
