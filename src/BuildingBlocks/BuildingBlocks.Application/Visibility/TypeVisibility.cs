namespace BuildingBlocks.Application.Visibility;

/// <summary>Lo que dicen los permisos sobre un tipo de elemento para una persona.</summary>
/// <param name="IsClosed">
/// Tiene «Sin acceso» a todo el tipo: no ve ni lo suyo, salvo lo que se le comparta expresamente.
/// </param>
/// <param name="Shared">Lo que se ha compartido con ella, con uno de sus equipos o con su rol.</param>
/// <param name="Denied">Los elementos concretos a los que se le ha quitado el acceso.</param>
public sealed record TypeVisibility(bool IsClosed, Guid[] Shared, Guid[] Denied)
{
    /// <summary>Sin permisos escritos: ve lo suyo y nada más.</summary>
    public static readonly TypeVisibility OwnOnly = new(false, [], []);

    /// <summary>Nada en absoluto.</summary>
    public static readonly TypeVisibility Nothing = new(true, [], []);
}
