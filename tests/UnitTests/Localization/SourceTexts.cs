using System.Text;
using System.Text.RegularExpressions;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace UnitTests.Localization;

/// <summary>Un texto escrito en el código y dónde está.</summary>
/// <param name="Key">El texto con sus huecos numerados: <c>«{0}» no es una fecha</c>.</param>
public sealed record SourceText(string Key, string Location);

/// <summary>
/// Saca del código de <c>src/</c> los textos que puede acabar leyendo una persona, para comprobar
/// que todos tienen su versión en inglés.
///
/// <b>Se lee el código y no se espera a que falle la pantalla.</b> Un mensaje sin traducir no rompe
/// nada: sale en español en mitad de una pantalla en inglés, y sólo lo ve quien usa ese idioma.
/// </summary>
public static class SourceTexts
{
    /// <summary>Carpetas y ficheros cuyos textos no llegan a la pantalla de nadie, y por qué.</summary>
    private static readonly string[] Excluded =
    [
        "/bin/", "/obj/",
        "/Migrations/",                    // historia de la base de datos
        "/Seeding/",                       // datos de demostración
        "/Services/DataSeederService.cs",
        "/Startup/",                       // configuración: la lee quien despliega
        "/Tags/LegacyTicketTagsConverter.cs",
        "/BuiltIn/", "/BuiltInTemplates.cs", // etiquetas y plantillas: traen los dos idiomas escritos
        "/Localization/",
        "/Persistence/TenantIsolationVerifier.cs", // impide arrancar: lo lee quien despliega
        "/BuildingBlocks.Infrastructure/InfrastructureExtensions.cs",
        "/Identity.Infrastructure/Services/JwtService.cs",
        "/BuildingBlocks.Observability/",
    ];

    /// <summary>Lo que hace español a un texto: una tilde, una eñe, unas comillas latinas o una palabra corriente.</summary>
    private static readonly Regex Spanish = new(
        @"[áéíóúñü«»¿¡]|\b(el|la|los|las|un|una|de|del|en|y|o|por|para|con|sin|no|ya|es|está|son|que|se|su|tu|al|hay|falta|nombre|excede|caracteres|debe|admite|hasta|tener|formato|estado|prioridad|campos|obligatorios|acceso|denegado|completado|abierto|cerrado|resuelto|usuario|requerid[oa]|contrasena)\b",
        RegexOptions.IgnoreCase);

    private static readonly Regex CultureName = new("^[a-z]{2}(-[A-Z]{2})?$");

    /// <summary>Llamadas cuyos textos acaban en la pantalla sea cual sea el idioma en que estén escritos.</summary>
    private static readonly HashSet<string> ShownCalls =
        ["Failure", "BadRequest", "NotFound", "Conflict", "Problem", "WithMessage", "Translate", "Format"];

    /// <summary>Tipos cuyos textos son etiquetas de pantalla, aunque sean de una sola palabra.</summary>
    private static readonly HashSet<string> LabelTypes =
        ["Option", "AvailableField", "AvailableMeasure", "AvailableOperator", "DataSource", "ReportTable"];

    public static IReadOnlyList<SourceText> ReadAll(string src)
    {
        var texts = new List<SourceText>();

        foreach (var file in Directory.EnumerateFiles(src, "*.cs", SearchOption.AllDirectories))
        {
            var path = "/" + Path.GetRelativePath(src, file).Replace('\\', '/');
            if (Excluded.Any(path.Contains)) continue;

            var root = CSharpSyntaxTree.ParseText(File.ReadAllText(file)).GetRoot();

            foreach (var expression in root.DescendantNodes().OfType<ExpressionSyntax>().Where(IsWholeText))
            {
                if (IsNotShown(expression)) continue;

                var holes = 0;
                // «Estos eventos no existen: » lleva el valor detrás, en otra expresión.
                var key = KeyOf(expression, ref holes).TrimEnd(' ', ':');
                if (!IsText(key, expression)) continue;

                var line = expression.GetLocation().GetLineSpan().StartLinePosition.Line + 1;
                texts.Add(new SourceText(key, $"{path[1..]}:{line}"));
            }
        }

        return texts;
    }

    /// <summary>Un texto entero: no el trozo de una suma, que por separado no significa nada.</summary>
    private static bool IsWholeText(ExpressionSyntax e)
        => IsString(e) && !(e.Parent is BinaryExpressionSyntax parent && IsString(parent));

    private static bool IsString(ExpressionSyntax e) => e switch
    {
        LiteralExpressionSyntax l => l.IsKind(SyntaxKind.StringLiteralExpression),
        InterpolatedStringExpressionSyntax => true,
        BinaryExpressionSyntax b when b.IsKind(SyntaxKind.AddExpression) => IsString(b.Left) || IsString(b.Right),
        _ => false,
    };

    private static string KeyOf(ExpressionSyntax e, ref int holes)
    {
        switch (e)
        {
            case LiteralExpressionSyntax l when l.IsKind(SyntaxKind.StringLiteralExpression):
                return l.Token.ValueText;

            case InterpolatedStringExpressionSyntax interpolated:
            {
                var key = new StringBuilder();
                foreach (var part in interpolated.Contents)
                    key.Append(part is InterpolatedStringTextSyntax text ? text.TextToken.ValueText : $"{{{holes++}}}");
                return key.ToString();
            }

            case BinaryExpressionSyntax b when IsString(b):
            {
                var left = KeyOf(b.Left, ref holes);
                return left + KeyOf(b.Right, ref holes);
            }

            default:
                return $"{{{holes++}}}";
        }
    }

    private static bool IsText(string key, ExpressionSyntax e)
    {
        if (!key.Any(char.IsLetter) || CultureName.IsMatch(key)) return false;
        if (Spanish.IsMatch(Regex.Replace(key, @"\{\d+[^}]*\}", " "))) return true;

        if (e.Parent is ArgumentSyntax { Parent.Parent: InvocationExpressionSyntax call }
            && ShownCalls.Contains((call.Expression as MemberAccessExpressionSyntax)?.Name.Identifier.Text ?? call.Expression.ToString())
            && call.Expression.ToString() is not ("string.Format" or "Regex.Replace"))
            return true;

        return char.IsUpper(key.FirstOrDefault(char.IsLetter)) && LabelTypes.Contains(CreatedType(e) ?? "");
    }

    /// <summary>El tipo que se construye con este texto, si es que se construye uno.</summary>
    private static string? CreatedType(ExpressionSyntax e)
        => e.Parent is ArgumentSyntax { NameColon: not { Name.Identifier.Text: "Key" }, Parent: ArgumentListSyntax { Parent: { } creation } }
            ? creation switch
            {
                ObjectCreationExpressionSyntax o => o.Type.ToString(),
                ImplicitObjectCreationExpressionSyntax i => DeclaredType(i),
                _ => null,
            }
            : null;

    /// <summary>De un <c>new(…)</c> sin tipo, el que declara el miembro en el que está.</summary>
    private static string? DeclaredType(SyntaxNode node)
        => (node.FirstAncestorOrSelf<MemberDeclarationSyntax>() switch
            {
                MethodDeclarationSyntax method => method.ReturnType,
                PropertyDeclarationSyntax property => property.Type,
                FieldDeclarationSyntax field => field.Declaration.Type,
                _ => null,
            })?.DescendantNodesAndSelf().OfType<IdentifierNameSyntax>().LastOrDefault()?.ToString();

    /// <summary>Registro del servidor, atributos y comparaciones: no los lee quien usa la aplicación.</summary>
    private static bool IsNotShown(ExpressionSyntax e)
    {
        if (e.Parent is BinaryExpressionSyntax or ConstantPatternSyntax or CaseSwitchLabelSyntax) return true;

        foreach (var ancestor in e.Ancestors())
        {
            if (ancestor is AttributeSyntax) return true;
            if (ancestor is InvocationExpressionSyntax { Expression: MemberAccessExpressionSyntax call }
                && (call.Name.ToString().StartsWith("Log", StringComparison.Ordinal)
                    || call.Expression.ToString() is "Console"))
                return true;
            if (ancestor is StatementSyntax or MemberDeclarationSyntax) return false;
        }

        return false;
    }
}
