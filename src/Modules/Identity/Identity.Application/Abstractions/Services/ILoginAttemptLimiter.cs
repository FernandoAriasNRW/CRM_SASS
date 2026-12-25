namespace Identity.Application.Abstractions.Services;

/// <summary>Cuenta los inicios de sesión fallidos y corta cuando son demasiados.</summary>
public interface ILoginAttemptLimiter
{
  /// <summary>
  /// Apunta un intento <b>antes</b> de comprobar la contraseña. Falso si ya no quedan.
  ///
  /// Se apunta antes y se devuelve si acierta: contándolo después, mil peticiones a la vez
  /// pasarían todas la comprobación antes de que fallara la primera.
  /// </summary>
  bool TryBegin(string account, string address);

  /// <summary>La contraseña era buena: el intento no cuenta y la cuenta vuelve a cero.</summary>
  void Succeeded(string account, string address);
}
