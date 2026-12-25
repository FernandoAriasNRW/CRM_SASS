using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Domain;
using Identity.Application.DTOs;

namespace Identity.Application.Commands;

/// <param name="ClientAddress">
/// Desde dónde se intenta. La pone el endpoint; si viniera en el cuerpo se ignora, porque bastaría
/// con cambiarla en cada petición para saltarse el límite de intentos.
/// </param>
public sealed record LoginCommand(string Email, string Password, string? ClientAddress = null) : ICommand<LoginResult>;
