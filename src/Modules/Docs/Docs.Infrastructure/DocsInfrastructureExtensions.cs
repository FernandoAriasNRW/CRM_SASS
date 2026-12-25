using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Docs.Infrastructure.Persistence;
using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Infrastructure.Persistence;

namespace Docs.Infrastructure;

public static class DocsInfrastructureExtensions
{
    public static IServiceCollection AddDocsInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection") 
            ?? throw new InvalidOperationException("Connection string not found.");

        services.AddDbContext<DocsDbContext>(options =>
        {
            var provider = configuration["Database:Provider"] ?? "MySql";
            if (provider.Equals("MySql", StringComparison.OrdinalIgnoreCase))
            {
                options.UseMySql(connectionString, ServerVersion.Parse("8.0.32-mysql"),
            mysql => mysql.TranslateParameterizedCollectionsToConstants());
            }
        });

        services.AddScoped<IUnitOfWork<DocsDbContext>>(sp => new UnitOfWork<DocsDbContext>(
            sp.GetRequiredService<DocsDbContext>(),
            sp.GetRequiredService<BuildingBlocks.Infrastructure.Outbox.IOutboxService>(),
            sp.GetRequiredService<TimeProvider>()
        ));

        services.AddScoped<Docs.Application.Abstractions.Repositories.IDocumentRepository, Repositories.DocumentRepository>();

        // Las menciones y el puerto que las consulta desde fuera. Ver IDocumentMentions.
        services.AddScoped<Docs.Application.Mentions.IMentionRepository,
                           Persistence.MentionRepository>();
        services.AddScoped<Docs.Application.Mentions.MentionUpdater>();
        services.AddScoped<BuildingBlocks.Application.Abstractions.IDocumentMentions,
                           Persistence.DocumentMentionsAdapter>();

        // Qué documentos existen y cómo se llaman, para los que los enlazan. Ver IDocumentCatalog.
        services.AddScoped<BuildingBlocks.Application.Abstractions.IDocumentCatalog,
                           Persistence.DocumentCatalog>();
        
        return services;
    }
}
