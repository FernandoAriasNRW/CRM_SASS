using BuildingBlocks.Domain;
using BuildingBlocks.Infrastructure.Outbox;
using BuildingBlocks.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Reporting.Application.Abstractions;
using Reporting.Application.Abstractions.Repositories;
using Reporting.Application.Dashboards;
using Reporting.Infrastructure.Persistence;
using Reporting.Infrastructure.Repositories;

namespace Reporting.Infrastructure;

public static class ReportingInfrastructureExtensions
{
    public static IServiceCollection AddReportingInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddDbContext<ReportingDbContext>(options =>
            options.UseMySql(configuration.GetConnectionString("DefaultConnection"), Microsoft.EntityFrameworkCore.ServerVersion.Parse("8.0.32-mysql"),
            mysql => mysql.TranslateParameterizedCollectionsToConstants()));

        services.AddScoped<IOutboxService, OutboxService>();
        services.AddScoped<IReportingUnitOfWork, ReportingModuleUnitOfWork>();

        services.AddScoped<IReportRepository, EfReportRepository>();
        services.AddScoped<BuildingBlocks.Application.Abstractions.ITagReferences, Persistence.ReportingTagReferences>();
        services.AddScoped<Reporting.Application.Exports.IExportRepository,
                           Reporting.Infrastructure.Persistence.ExportRepository>();

        // Los tres escritores se registran juntos y el selector los recibe todos. Añadir un
        // formato nuevo es añadir una clase aquí; nadie más se entera.
        services.AddSingleton<Reporting.Application.Exports.IReportWriter,
                              Reporting.Infrastructure.Exports.CsvWriter>();
        services.AddSingleton<Reporting.Application.Exports.IReportWriter,
                              Reporting.Infrastructure.Exports.ExcelWriter>();
        services.AddSingleton<Reporting.Application.Exports.IReportWriter,
                              Reporting.Infrastructure.Exports.PdfWriter>();
        services.AddSingleton<Reporting.Infrastructure.Exports.ReportWriters>();

        services.AddScoped<Reporting.Application.Schedules.IScheduleRepository,
                           Reporting.Infrastructure.Persistence.ScheduleRepository>();
        services.AddScoped<ICustomDashboardRepository, CustomDashboardRepository>();

        // `IDashboardRepository` NO se registra aquí. Sus consultas cruzan tres módulos, así que
        // su implementación vive en el host —ApiHost/Reporting/DashboardQueries.cs— y allí se
        // registra. El módulo declara qué necesita; quién se lo da es cosa de quien compone.

        return services;
    }
}
