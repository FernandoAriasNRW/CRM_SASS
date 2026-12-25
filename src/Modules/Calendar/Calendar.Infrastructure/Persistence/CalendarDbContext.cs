using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Visibility;
using BuildingBlocks.Infrastructure.Persistence;
using Calendar.Domain.Entities;
using Calendar.Domain.ValueObjects;
using Microsoft.EntityFrameworkCore;

namespace Calendar.Infrastructure.Persistence;

/// <summary>
/// DbContext para el módulo Calendar.
/// </summary>
public sealed class CalendarDbContext(DbContextOptions<CalendarDbContext> options, IUserContext? userContext, IVisibilityScope visibility)
    : VisibilityDbContext(options, userContext, visibility)
{
    public DbSet<CalendarEvent> CalendarEvents => Set<CalendarEvent>();

    private static readonly int HolidayType = CalendarEventType.Holiday.Value;

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Aplicar configuraciones desde el ensamblado
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(CalendarDbContext).Assembly);

      // Aislamiento por tenant y soft delete, compuestos en un solo filtro.
      //
      // Un evento lo ve quien lo organiza y quien ve el proyecto al que está enlazado. Los festivos
      // son de toda la organización.
      ApplyFilters(modelBuilder,
          VisibleWhen<CalendarEvent>(e => SeesEverything
              || e.OrganizerId == ViewerId
              || e.TypeValue == HolidayType
              || (e.ProjectId != null && VisibleProjectIds.Contains(e.ProjectId.Value))));
    }

}
