namespace DrumBun.Api.Tests;

/// <summary>
/// Toate testele de integrare folosesc aceeași instanță a API-ului și aceeași bază (drumbun_test),
/// una după alta, nu în paralel, ca să nu-și încurce datele.
/// </summary>
[CollectionDefinition(Name)]
public sealed class ApiCollection : ICollectionFixture<DrumBunFactory>
{
    public const string Name = "API pe drumbun_test";
}
