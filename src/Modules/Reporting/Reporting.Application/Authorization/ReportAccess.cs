using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Authorization;
using Reporting.Domain.Entities;

namespace Reporting.Application.Authorization;

/// <summary>
/// Quién puede cambiar un informe o su programación: su autor —o quien lo recibe, si es una
/// programación—, un administrador, o quien tenga <c>Full</c> sobre los informes. Quién lo ve,
/// y por tanto lo exporta o se lo programa, lo decide el filtro de lectura (<c>ReportingDbContext</c>).
/// </summary>
public static class ReportAccess
{
    private const string EntityType = "Report";

    /// <summary>Lanza <see cref="UnauthorizedAccessException"/> (un 403) si no puede.</summary>
    public static Task EnsureCanManageAsync(
        this IEntityPermissionService permissions, Report report, IUserContext user, CancellationToken ct)
        => permissions.EnsureOwnerOrManagerAsync(
            report.TenantId, user.UserId, report.CreatedById, EntityType, report.Id, ct);

    /// <inheritdoc cref="EnsureCanManageAsync(IEntityPermissionService, Report, IUserContext, CancellationToken)"/>
    public static Task EnsureCanManageAsync(
        this IEntityPermissionService permissions, ReportSchedule schedule, IUserContext user, CancellationToken ct)
        => permissions.EnsureOwnerOrManagerAsync(
            schedule.TenantId, user.UserId, schedule.RecipientId, EntityType, schedule.ReportId, ct);
}
