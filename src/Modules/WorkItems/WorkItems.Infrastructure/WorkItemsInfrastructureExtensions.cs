using BuildingBlocks.Domain;
using WorkItems.Application.Abstractions;
using BuildingBlocks.Infrastructure.Outbox;
using BuildingBlocks.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using WorkItems.Application.Abstractions.Queries;
using WorkItems.Application.Abstractions.Repositories;
using WorkItems.Infrastructure.Persistence;
using WorkItems.Infrastructure.Queries;
using WorkItems.Infrastructure.Repositories;

namespace WorkItems.Infrastructure;

public static class WorkItemsInfrastructureExtensions
{
  public static IServiceCollection AddWorkItemsInfrastructure(
      this IServiceCollection services, IConfiguration configuration)
  {
    // Consultas partidas, y para **todo** el contexto. Los responsables y la checklist son
    // colecciones propiedad de la tarea, y EF las une a la consulta cada vez que se lee un campo
    // compuesto (`Title.Value`, `Status.Value`…), aunque sólo se pida ese texto. En una sola
    // consulta las uniones se multiplican entre sí: tres responsables y veinte puntos eran 648.000
    // filas y casi un minuto para abrir una tarea. Partidas, cada colección se lee una vez.
    services.AddDbContext<WorkItemsDbContext>(options =>
        options.UseMySql(
            configuration.GetConnectionString("DefaultConnection"),
            Microsoft.EntityFrameworkCore.ServerVersion.Parse("8.0.32-mysql"),
            mysql => mysql
                .UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)
                .TranslateParameterizedCollectionsToConstants()));

    // 1. Primero OutboxService
    services.AddScoped<IOutboxService, OutboxService>();

    // 2. UnitOfWork con OutboxService inyectado
    services.AddScoped<IWorkItemsUnitOfWork, WorkItemsModuleUnitOfWork>();

    services.AddScoped<ITaskRepository, EfTaskRepository>();
    services.AddScoped<ITaskDependencyRepository, EfTaskDependencyRepository>();
    services.AddScoped<WorkItems.Application.Attachments.IAttachedDocumentRepository, EfAttachedDocumentRepository>();
    services.AddScoped<ITaskQueries, TaskQueries>();
    services.AddScoped<BuildingBlocks.Application.Abstractions.ITagReferences, Persistence.TaskTagReferences>();

    services.AddScoped<Recurrence.RecurringTaskGenerator>();
    services.AddHostedService<Recurrence.RecurringTasksWorker>();

    return services;
  }
}
