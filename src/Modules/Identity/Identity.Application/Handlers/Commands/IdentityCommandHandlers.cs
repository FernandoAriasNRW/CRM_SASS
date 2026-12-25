using BuildingBlocks.Domain;
using Identity.Application.Abstractions;
using BuildingBlocks.Application.Abstractions;
using Identity.Application.Abstractions.Repositories;
using Identity.Application.Abstractions.Services;
using Identity.Application.Commands;
using Identity.Application.DTOs;
using Identity.Domain.Entities;
using Identity.Domain.ValueObjects;

namespace Identity.Application.Handlers.Commands;

/// <summary>
/// Handler para login de usuario.
/// </summary>
public sealed class LoginCommandHandler(
    IUserRepository userRepository,
    IJwtService jwtService,
    ILoginAttemptLimiter attempts) : ICommandHandler<LoginCommand, LoginResult>
{
  public const string TooManyAttempts = "Demasiados intentos de inicio de sesión. Espera unos minutos y vuelve a probar.";

  /// <summary>
  /// Contra qué se comprueba la contraseña cuando la cuenta no existe. Sin esto esa respuesta
  /// llegaba en 2 ms y la de una cuenta real en 300, y con un reloj se sabía qué correos existen.
  /// </summary>
  private static readonly Lazy<string> UnknownAccountHash =
      new(() => PasswordHash.Create(DateTime.UnixEpoch, Guid.NewGuid().ToString()).Value);

  private readonly IUserRepository _userRepository = userRepository;
  private readonly IJwtService _jwtService = jwtService;

  public async Task<Result<LoginResult>> Handle(LoginCommand request, CancellationToken cancellationToken)
  {
    var user = await _userRepository.FindByEmailAsync(request.Email, cancellationToken);

    // Por persona y no por lo tecleado: la base no distingue acentos, así que «àdmin@» y «admin@»
    // son la misma cuenta y con el texto cada variante estrenaría sus intentos.
    var account = user?.Id.ToString() ?? request.Email.Trim().ToLowerInvariant();
    var address = request.ClientAddress ?? "unknown";

    if (!attempts.TryBegin(account, address))
      return Result<LoginResult>.Failure(TooManyAttempts);

    var matches = PasswordHash.Verify(request.Password, user?.PasswordHash?.Value ?? UnknownAccountHash.Value);
    if (user?.PasswordHash is null || !matches)
      return Result<LoginResult>.Failure("Credenciales inválidas");

    attempts.Succeeded(account, address);

    var (accessToken, accessExpires, refreshToken, refreshExpires) = _jwtService.GenerateTokens(UserDto.FromEntity(user));

    return Result<LoginResult>.Success(new LoginResult(
        accessToken,
        accessExpires,
        refreshToken,
        refreshExpires));
  }
}
/// <summary>
/// Handler para refresh token.
/// </summary>
public sealed class RefreshTokenCommandHandler(IJwtService jwtService, IUserRepository userRepository)
    : ICommandHandler<RefreshTokenCommand, LoginResult>
{
  private readonly IJwtService _jwtService = jwtService;
  private readonly IUserRepository _userRepository = userRepository;

  public async Task<Result<LoginResult>> Handle(RefreshTokenCommand request, CancellationToken cancellationToken)
  {
      var principal = _jwtService.ValidateToken(request.RefreshToken);
      if (principal is null)
          return Result<LoginResult>.Failure("Token de actualización inválido o expirado");

      // Simétrico a la comprobación del middleware: un access token no debe
      // servir para renovar sesión indefinidamente.
      var tokenType = System.Linq.Enumerable
          .FirstOrDefault(principal.Claims, c => c.Type == "token_type")?.Value;
      if (tokenType != "refresh")
          return Result<LoginResult>.Failure("Token de actualización inválido o expirado");

      var userIdStr = System.Linq.Enumerable.FirstOrDefault(principal.Claims, c => c.Type == "sub")?.Value;
      if (string.IsNullOrEmpty(userIdStr) || !Guid.TryParse(userIdStr, out var userId))
          return Result<LoginResult>.Failure("Token inválido");

      // Sin filtrar por tenant: al renovar no hay sesión activa, sólo la cookie.
      var user = await _userRepository.FindForSessionRenewalAsync(userId, cancellationToken);
      if (user is null)
          return Result<LoginResult>.Failure("Usuario no encontrado");

      var (accessToken, accessExpires, newRefreshToken, refreshExpires) = _jwtService.GenerateTokens(UserDto.FromEntity(user));

      return Result<LoginResult>.Success(new LoginResult(
          accessToken,
          accessExpires,
          newRefreshToken,
          refreshExpires));
  }
}
/// <summary>
/// Handler para crear un nuevo usuario.
/// </summary>
public sealed class CreateUserCommandHandler(
    TimeProvider timeProvider,
    IUserRepository userRepository,
    IIdentityUnitOfWork unitOfWork) : ICommandHandler<CreateUserCommand, UserDto>
{
  private readonly IUserRepository _userRepository = userRepository;
  private readonly IIdentityUnitOfWork _unitOfWork = unitOfWork;

  public async Task<Result<UserDto>> Handle(CreateUserCommand request, CancellationToken cancellationToken)
  {
    if (await _userRepository.EmailExistsAsync(request.Email, null, cancellationToken))
      return Result<UserDto>.Failure("El email ya está registrado");

    var emailResult = Email.Create(request.Email);
    if (emailResult.IsFailure)
      return Result<UserDto>.Failure(emailResult.Error!);

    PasswordHash passwordHash;
    try { passwordHash = PasswordHash.Create(timeProvider.GetUtcNow().UtcDateTime, request.Password); }
    catch (ArgumentException ex) { return Result<UserDto>.Failure(ex.Message); }

    var role = UserRole.FromName<UserRole>(request.Role) ?? UserRole.Member;
    var userResult = User.Create(timeProvider.GetUtcNow().UtcDateTime, request.TenantId, request.Name, emailResult.Value!, passwordHash, role);

    if (userResult.IsFailure)
      return Result<UserDto>.Failure(userResult.Error!);

    var user = userResult.Value!;
    await _userRepository.AddAsync(user, cancellationToken);
    await _unitOfWork.SaveChangesAsync(cancellationToken);

    return Result<UserDto>.Success(UserDto.FromEntity(user));
  }
}

/// <summary>
/// Handler para actualizar un usuario.
/// </summary>
public sealed class UpdateUserCommandHandler(
    IUserRepository userRepository,
    IIdentityUnitOfWork unitOfWork) : ICommandHandler<UpdateUserCommand, UserDto>
{
  private readonly IUserRepository _userRepository = userRepository;
  private readonly IIdentityUnitOfWork _unitOfWork = unitOfWork;

  public async Task<Result<UserDto>> Handle(UpdateUserCommand request, CancellationToken cancellationToken)
  {
    var user = await _userRepository.GetByIdAsync(request.UserId, includeDeleted: false, cancellationToken);

    if (user is null)
      return Result<UserDto>.Failure("Usuario no encontrado");

    if (user.IsDeleted)
      return Result<UserDto>.Failure("No se puede modificar un usuario eliminado");

    if (!string.IsNullOrEmpty(request.Email) &&
        await _userRepository.EmailExistsAsync(request.Email, request.UserId, cancellationToken))
      return Result<UserDto>.Failure("El email ya está en uso");

    Email? newEmail = null;
    if (!string.IsNullOrEmpty(request.Email))
    {
      var emailResult = Email.Create(request.Email);
      if (emailResult.IsFailure)
        return Result<UserDto>.Failure(emailResult.Error!);
      newEmail = emailResult.Value;
    }

    user.UpdateProfile(request.Name, newEmail, null, null);

    if (!string.IsNullOrEmpty(request.Role))
    {
      var newRole = UserRole.FromName<UserRole>(request.Role) ?? UserRole.Member;

      // La misma regla que al borrar: quitarle el rol al último administrador deja la
      // organización sin nadie que pueda gestionar personas ni permisos, y sin forma de arreglarlo
      // desde la aplicación.
      if (user.Role == UserRole.Admin && newRole != UserRole.Admin
          && await _userRepository.GetAdminCountAsync(cancellationToken) <= 1)
        return Result<UserDto>.Failure("No se puede quitar el rol al último administrador");

      var roleResult = user.ChangeRole(newRole);
      if (roleResult.IsFailure)
        return Result<UserDto>.Failure(roleResult.Error!);
    }

    await _userRepository.UpdateAsync(user, cancellationToken);
    await _unitOfWork.SaveChangesAsync(cancellationToken);

    return Result<UserDto>.Success(UserDto.FromEntity(user));
  }
}

/// <summary>
/// Handler para actualizar el perfil del usuario autenticado.
/// </summary>
public sealed class UpdateProfileCommandHandler(
    IUserRepository userRepository,
    IIdentityUnitOfWork unitOfWork) : ICommandHandler<UpdateProfileCommand, UserDto>
{
  private readonly IUserRepository _userRepository = userRepository;
  private readonly IIdentityUnitOfWork _unitOfWork = unitOfWork;

  public async Task<Result<UserDto>> Handle(UpdateProfileCommand request, CancellationToken cancellationToken)
  {
    var user = await _userRepository.GetByIdAsync(request.UserId, includeDeleted: false, cancellationToken);

    if (user is null)
      return Result<UserDto>.Failure("Usuario no encontrado");

    if (user.IsDeleted)
      return Result<UserDto>.Failure("No se puede modificar un usuario eliminado");

    if (!string.IsNullOrEmpty(request.Email) &&
        await _userRepository.EmailExistsAsync(request.Email, request.UserId, cancellationToken))
      return Result<UserDto>.Failure("El email ya está en uso");

    Email? newEmail = null;
    if (!string.IsNullOrEmpty(request.Email))
    {
      var emailResult = Email.Create(request.Email);
      if (emailResult.IsFailure)
        return Result<UserDto>.Failure(emailResult.Error!);
      newEmail = emailResult.Value;
    }

    user.UpdateProfile(request.Name, newEmail, request.PhoneNumber, request.Bio);

    await _userRepository.UpdateAsync(user, cancellationToken);
    await _unitOfWork.SaveChangesAsync(cancellationToken);

    return Result<UserDto>.Success(UserDto.FromEntity(user));
  }
}

/// <summary>
/// Handler para eliminar (soft delete) un usuario.
/// </summary>
public sealed class DeleteUserCommandHandler(
    TimeProvider timeProvider,
    IUserRepository userRepository,
    IIdentityUnitOfWork unitOfWork) : ICommandHandler<DeleteUserCommand, bool>
{
  private readonly IUserRepository _userRepository = userRepository;
  private readonly IIdentityUnitOfWork _unitOfWork = unitOfWork;

  public async Task<Result<bool>> Handle(DeleteUserCommand request, CancellationToken cancellationToken)
  {
    var user = await _userRepository.GetByIdAsync(request.UserId, includeDeleted: false, cancellationToken);

    if (user is null)
      return Result<bool>.Failure("Usuario no encontrado");

    if (user.IsDeleted)
      return Result<bool>.Failure("El usuario ya ha sido eliminado");

    // Verificar si es el último administrador (lógica de negocio)
    if (user.Role == UserRole.Admin)
    {
      var adminCount = await _userRepository.GetAdminCountAsync(cancellationToken);
      if (adminCount <= 1)
        return Result<bool>.Failure("No se puede eliminar al último administrador del sistema");
    }

    user.Delete(timeProvider.GetUtcNow().UtcDateTime, request.DeletedBy);

    await _userRepository.UpdateAsync(user, cancellationToken);
    await _unitOfWork.SaveChangesAsync(cancellationToken);

    return Result<bool>.Success(true);
  }
}

/// <summary>
/// Handler para restaurar un usuario eliminado.
/// </summary>
public sealed class RestoreUserCommandHandler(
    IUserRepository userRepository,
    IIdentityUnitOfWork unitOfWork) : ICommandHandler<RestoreUserCommand, UserDto>
{
  private readonly IUserRepository _userRepository = userRepository;
  private readonly IIdentityUnitOfWork _unitOfWork = unitOfWork;

  public async Task<Result<UserDto>> Handle(RestoreUserCommand request, CancellationToken cancellationToken)
  {
    var user = await _userRepository.GetByIdAsync(request.UserId, includeDeleted: true, cancellationToken);

    if (user is null)
      return Result<UserDto>.Failure("Usuario no encontrado");

    if (!user.IsDeleted)
      return Result<UserDto>.Failure("El usuario no está eliminado");

    user.Restore();

    await _userRepository.UpdateAsync(user, cancellationToken);
    await _unitOfWork.SaveChangesAsync(cancellationToken);

    return Result<UserDto>.Success(UserDto.FromEntity(user));
  }
}

/// <summary>
/// Handler para cambiar contraseña.
/// </summary>
public sealed class ChangePasswordCommandHandler(
    TimeProvider timeProvider,
    IUserRepository userRepository,
    IIdentityUnitOfWork unitOfWork) : ICommandHandler<ChangePasswordCommand, bool>
{
  private readonly IUserRepository _userRepository = userRepository;
  private readonly IIdentityUnitOfWork _unitOfWork = unitOfWork;

  public async Task<Result<bool>> Handle(ChangePasswordCommand request, CancellationToken cancellationToken)
  {
    var user = await _userRepository.GetByIdAsync(request.UserId, includeDeleted: false, cancellationToken);

    if (user is null)
      return Result<bool>.Failure("Usuario no encontrado");

    if (user.IsDeleted)
      return Result<bool>.Failure("No se puede cambiar la contraseña de un usuario eliminado");

    // **Se comprueba la contraseña actual, y esto faltaba.**
    //
    // El comando la recibía desde el principio y el handler la ignoraba: cambiaba la contraseña
    // pasara lo que pasara. No llegó a estar expuesto —ningún endpoint lo llamaba— pero eso es
    // suerte, no diseño: en cuanto se conecta la pantalla, cualquiera que encontrara una sesión
    // abierta podría cambiar la contraseña sin conocer la anterior y quedarse con la cuenta.
    //
    // Se verifica igual que en el inicio de sesión, con la misma función: dos formas distintas de
    // comprobar la misma contraseña acabarían discrepando.
    if (user.PasswordHash is null || !PasswordHash.Verify(request.CurrentPassword, user.PasswordHash.Value))
      return Result<bool>.Failure("La contraseña actual no es correcta");

    PasswordHash newHash;
    try { newHash = PasswordHash.Create(timeProvider.GetUtcNow().UtcDateTime, request.NewPassword); }
    catch (ArgumentException ex) { return Result<bool>.Failure(ex.Message); }

    user.ChangePassword(newHash);

    await _userRepository.UpdateAsync(user, cancellationToken);
    await _unitOfWork.SaveChangesAsync(cancellationToken);

    return Result<bool>.Success(true);
  }
}

public sealed class LogoutCommandHandler : ICommandHandler<LogoutCommand, bool>
{
  public Task<Result<bool>> Handle(LogoutCommand request, CancellationToken cancellationToken)
  {
    return Task.FromResult(Result<bool>.Success(true));
  }
}
