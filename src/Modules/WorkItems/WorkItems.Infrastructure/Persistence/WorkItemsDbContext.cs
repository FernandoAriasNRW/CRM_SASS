using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Application.Visibility;
using BuildingBlocks.Domain;
using BuildingBlocks.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using WorkItems.Domain.Entities;
using WorkItems.Domain.ValueObjects;

namespace WorkItems.Infrastructure.Persistence;

public sealed class WorkItemsDbContext(DbContextOptions<WorkItemsDbContext> options, IUserContext? userContext, IVisibilityScope visibility)
    : VisibilityDbContext(options, userContext, visibility)
{
  public DbSet<WorkTask> Tasks => Set<WorkTask>();
  public DbSet<TaskDependency> TaskDependencies => Set<TaskDependency>();
  public DbSet<AttachedDocument> AttachedDocuments => Set<AttachedDocument>();

  private TypeVisibility TaskVisibility => VisibilityOf(EntityTypes.Task);

  protected override void OnModelCreating(ModelBuilder modelBuilder)
  {
    base.OnModelCreating(modelBuilder);
    modelBuilder.ApplyConfigurationsFromAssembly(typeof(WorkItemsDbContext).Assembly);
    
    modelBuilder.Entity<WorkTask>().ComplexProperty(t => t.Title);
    modelBuilder.Entity<WorkTask>().ComplexProperty(t => t.Status);

    // La prioridad llega después que las tareas, así que las filas que ya existen no la
    // traen. Con un valor por defecto en la base, la migración las rellena con «Normal» en
    // lugar de dejarlas con cadena vacía: una prioridad vacía no está en TaskPriority.All(),
    // así que no la pintaría ninguna vista ni la encontraría ningún filtro, y no daría
    // ningún error. Es exactamente cómo se colaron los TagIds nulos.
    //
    // La longitud no es decorativa: sin ella estas columnas serían `longtext`, y MySQL no
    // admite DEFAULT en TEXT (error 1101), así que la migración no se podría ni aplicar.
    modelBuilder.Entity<WorkTask>().ComplexProperty(t => t.Priority, p =>
    {
      p.Property(x => x.Value).HasMaxLength(20).HasDefaultValue(TaskPriority.Default.Value);
      p.Property(x => x.Name).HasMaxLength(20).HasDefaultValue(TaskPriority.Default.Name);
    });

    // Por aquí van todas las consultas de subtareas y las dos subconsultas del progreso del
    // padre, que se ejecutan por cada tarea de cada listado.
    modelBuilder.Entity<WorkTask>()
        .HasIndex(t => new { t.TenantId, t.ParentTaskId })
        .HasDatabaseName("IX_Tasks_TenantId_ParentTaskId");

    // Las tareas que ya existen no traen fecha de creación. Se rellenan con el momento de
    // aplicar la migración, que es lo único cierto que se sabe de ellas: no se conoce cuándo
    // se crearon de verdad, y ponerles una fecha hacia atrás las haría indistinguibles de un
    // dato real y falsearía las medias de tiempo de ciclo sin que nadie pudiera notarlo.
    //
    // La consecuencia hay que tenerla presente: durante las primeras semanas las medias
    // saldrán cortas, porque todo lo antiguo parece recién creado.
    modelBuilder.Entity<WorkTask>()
        .Property(t => t.CreatedAtUtc)
        .HasDefaultValueSql("CURRENT_TIMESTAMP(6)");

    // La fecha de cierre se queda nula en lo ya completado: no hay forma de saber cuándo se
    // cerró, y una media sobre fechas inventadas es peor que una media sobre menos datos.

    // El panel de informes filtra por inquilino y ordena por cierre para el tiempo de ciclo y
    // el diagrama de quemado. Sin este índice son recorridos completos de la tabla en cada
    // carga del dashboard, que es la pantalla que más se abre.
    modelBuilder.Entity<WorkTask>()
        .HasIndex(t => new { t.TenantId, t.CompletedAtUtc })
        .HasDatabaseName("IX_Tasks_TenantId_CompletedAtUtc");


    // Ahora **todas** las consultas llevan `ArchivedAtUtc IS NULL` y `IsDeleted = 0`, porque el
    // filtro global los añade. Sin este índice, esa condición se evalúa fila a fila sobre el
    // resultado del filtro de inquilino en cada listado.
    modelBuilder.Entity<WorkTask>()
        .HasIndex(x => new { x.TenantId, x.ArchivedAtUtc, x.IsDeleted })
        .HasDatabaseName("IX_Tasks_TenantId_ArchivedAtUtc_IsDeleted");
    // Los responsables son una colección propiedad de la tarea: se guardan en su tabla, pero se
    // alcanzan y se filtran siempre a través de ella, así que heredan su aislamiento por tenant.
    modelBuilder.Entity<WorkTask>().OwnsMany(t => t.Assignees, a =>
    {
      a.ToTable("TaskAssignees");
      a.WithOwner().HasForeignKey("WorkTaskId");
      a.Property(x => x.UserId).HasColumnName("UserId");
      a.HasKey("WorkTaskId", "UserId");
    });

    // El patrón de recurrencia va en las columnas de la propia tarea: es un valor de la tarea,
    // no una entidad con vida propia, y sacarlo a otra tabla obligaría a un join por cada
    // listado para no ganar nada.
    modelBuilder.Entity<WorkTask>().OwnsOne(t => t.Recurrence, r =>
    {
      r.Property(x => x.Frequency).HasColumnName("Recurrence_Frequency").HasMaxLength(20);
      r.Property(x => x.Interval).HasColumnName("Recurrence_Interval");
      r.Property(x => x.NextOccurrence).HasColumnName("Recurrence_NextOccurrence");
      r.Property(x => x.EndDate).HasColumnName("Recurrence_EndDate");
      r.Property(x => x.SeriesDay).HasColumnName("Recurrence_SeriesDay");

      // Por aquí busca el worker las series que tocan, y son pocas entre muchas tareas.
      r.HasIndex(x => x.NextOccurrence).HasDatabaseName("IX_Tasks_Recurrence_NextOccurrence");
    });

    // La checklist, también propiedad de la tarea. La posición se guarda porque el orden es del
    // usuario y la colección no vuelve ordenada.
    modelBuilder.Entity<WorkTask>().OwnsMany(t => t.Checklist, c =>
    {
      c.ToTable("TaskChecklistItems");
      c.WithOwner().HasForeignKey("WorkTaskId");
      c.HasKey("WorkTaskId", nameof(ChecklistItem.Id));
      c.Property(x => x.Text).HasMaxLength(ChecklistItem.MaxLength).IsRequired();
      c.Property(x => x.IsDone).IsRequired();
      c.Property(x => x.Position).IsRequired();
    });

    // `ToView` y no `ToTable`: es otra mirada a una tabla que ya existe, y así las migraciones no
    // intentan crearla.
    modelBuilder.Entity<ParentTask>().HasNoKey().ToView("Tasks");

    // La unicidad la garantiza la base y no sólo el handler: dos peticiones simultáneas
    // pasarían las dos la comprobación previa y dejarían la arista duplicada.
    modelBuilder.Entity<TaskDependency>()
        .HasIndex(d => new { d.TenantId, d.TaskId, d.DependsOnTaskId })
        .IsUnique()
        .HasDatabaseName("UX_TaskDependencies_Tenant_Task_DependsOn");

    // Por aquí se consulta «quién me bloquea» y «a quién bloqueo».
    modelBuilder.Entity<TaskDependency>()
        .HasIndex(d => new { d.TenantId, d.DependsOnTaskId })
        .HasDatabaseName("IX_TaskDependencies_Tenant_DependsOn");

    // Un documento está adjunto a una tarea una vez. Lo garantiza la base y no sólo el handler:
    // dos clics seguidos en «Adjuntar» pasarían los dos la comprobación previa.
    modelBuilder.Entity<AttachedDocument>(a =>
    {
      a.ToTable("AttachedDocuments");
      a.HasIndex(x => new { x.TenantId, x.TaskId, x.DocumentId })
          .IsUnique()
          .HasDatabaseName("UX_AttachedDocuments_Tenant_Task_Document");

      // Por aquí pregunta un documento en qué tareas está.
      a.HasIndex(x => new { x.TenantId, x.DocumentId })
          .HasDatabaseName("IX_AttachedDocuments_Tenant_Document");
    });

    // Aislamiento por tenant y soft delete, compuestos en un solo filtro.
    //
    // Una tarea la ve quien la creó, sus responsables, quien ve su proyecto, quien tiene la tarea de
    // la que cuelga y con quien se comparte. Compartir una tarea comparte sus subtareas.
    ApplyFilters(modelBuilder,
        VisibleWhen<WorkTask>(t => SeesEverything
            || TaskVisibility.Shared.Contains(t.Id)
            || (!TaskVisibility.IsClosed && !TaskVisibility.Denied.Contains(t.Id)
                && (t.CreatedById == ViewerId
                    || t.AssigneeId == ViewerId
                    || t.Assignees.Any(a => a.UserId == ViewerId)
                    || VisibleProjectIds.Contains(t.ProjectId)
                    || (t.ParentTaskId != null
                        && (TaskVisibility.Shared.Contains(t.ParentTaskId.Value)
                            || Set<ParentTask>().Any(p => p.Id == t.ParentTaskId
                                && (p.CreatedById == ViewerId || p.AssigneeId == ViewerId))))))),

        // Las dependencias no llevan regla porque impedir ciclos exige verlas todas; sus consultas
        // sólo enseñan las que unen tareas visibles.
        VisibleWhen<AttachedDocument>(a => SeesEverything || Set<WorkTask>().Any(t => t.Id == a.TaskId)));
  }
}
