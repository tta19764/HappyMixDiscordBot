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

/// <summary>
/// The cheapest CSFloat listing of an item with a float of <paramref name="Wear"/> or lower, in US dollars; no price when
/// nobody sells one.
/// </summary>
public sealed record FloatPrice(string MarketHashName, double Wear, decimal? Price, string? ListingId, DateTimeOffset CheckedAt);

public sealed record ListingLookup(PriceLookupStatus Status, decimal? Price, string? ListingId);

/// <summary>CSFloat's listings, searched one item at a time.</summary>
public interface ICsFloatListings
{
    /// <summary>Whether there is a key to search with.</summary>
    bool Enabled { get; }

    /// <summary>The cheapest one for sale now with a float of <paramref name="maxWear"/> or lower.</summary>
    Task<ListingLookup> CheapestAsync(string marketHashName, double maxWear, CancellationToken cancellationToken);
}
