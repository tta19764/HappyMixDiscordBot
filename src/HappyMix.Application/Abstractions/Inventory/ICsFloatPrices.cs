namespace HappyMix.Application.Abstractions.Inventory;

/// <summary>Where shown prices come from. CSFloat sells CS2 items only.</summary>
public enum PriceSource { Steam, CsFloat }

/// <summary>The lowest CSFloat listing of each CS2 item in US dollars, by market name, as of <paramref name="ReadAt"/>.</summary>
public sealed record CsFloatPriceList(IReadOnlyDictionary<string, decimal> Prices, DateTimeOffset ReadAt);

public interface ICsFloatPrices
{
    /// <summary>The latest price list, read again when it's old; null when CSFloat doesn't answer and there is no recent one.</summary>
    Task<CsFloatPriceList?> GetAsync(CancellationToken cancellationToken);
}
