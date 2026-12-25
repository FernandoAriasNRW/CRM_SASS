using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Visibility;
using BuildingBlocks.Domain;
using BuildingBlocks.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Projects.Domain.Entities;

namespace Projects.Infrastructure.Persistence;

/// <summary>
/// DbContext del modulo Projects. Hereda de TenantDbContext: el aislamiento por
/// tenant y el soft delete se aplican solos a toda entidad marcada.
/// </summary>
public sealed class ProjectsDbContext(DbContextOptions<ProjectsDbContext> options, IUserContext? userContext, IVisibilityScope visibility)
    : VisibilityDbContext(options, userContext, visibility)
{
  public DbSet<Space> Spaces => Set<Space>();
  public DbSet<Folder> Folders => Set<Folder>();
  public DbSet<Project> Projects => Set<Project>();

  private TypeVisibility ProjectVisibility => VisibilityOf(EntityTypes.Project);

  protected override void OnModelCreating(ModelBuilder modelBuilder)
  {
    base.OnModelCreating(modelBuilder);
    modelBuilder.ApplyConfigurationsFromAssembly(typeof(ProjectsDbContext).Assembly);

    modelBuilder.Entity<Project>().ComplexProperty(p => p.Name);
    modelBuilder.Entity<Project>().ComplexProperty(p => p.Status);

    // Aislamiento por tenant y soft delete, compuestos en un solo filtro.
    //
    // Un proyecto lo ve su dueño y con quien se comparte. Los espacios y las carpetas no llevan
    // regla: son el índice en que se ordenan, y sin verlos no se podría crear un proyecto.
    ApplyFilters(modelBuilder,
        VisibleWhen<Project>(p => SeesEverything
            || ProjectVisibility.Shared.Contains(p.Id)
            || (!ProjectVisibility.IsClosed && !ProjectVisibility.Denied.Contains(p.Id) && p.OwnerId == ViewerId)));
  }

}
