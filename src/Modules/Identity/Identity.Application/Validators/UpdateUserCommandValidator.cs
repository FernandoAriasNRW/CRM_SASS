using FluentValidation;
using Identity.Application.Commands;
using Identity.Domain.ValueObjects;

namespace Identity.Application.Validators;

public sealed class UpdateUserCommandValidator : AbstractValidator<UpdateUserCommand>
{
    public UpdateUserCommandValidator()
    {
        RuleFor(x => x.UserId)
            .NotEmpty().WithMessage("UserId es requerido");

        RuleFor(x => x.Email)
            .EmailAddress().WithMessage("Formato de email invalido")
            .When(x => !string.IsNullOrEmpty(x.Email));

        RuleFor(x => x.Role)
            .Must(r => UserRole.FromName<UserRole>(r!) is not null)
            .WithMessage("Rol debe ser Admin, Member o Guest")
            .When(x => !string.IsNullOrEmpty(x.Role));
    }
}
