namespace HappyMix.Application.Abstractions.Inventory;

/// <summary>Games whose Steam inventories are valued; the value is the Steam App ID (both use inventory context 2).</summary>
public enum InventoryGame { Dota2 = 570, Cs2 = 730 }

/// <summary>The currency a member sees values in. Steam prices are read in US dollars and converted with daily rates.</summary>
public enum InventoryCurrency { Usd = 0, Eur = 1, Uah = 2 }

/// <summary>How many euros and hryvnias one US dollar buys, from the National Bank of Ukraine's daily rates.</summary>
public sealed record ExchangeRates(decimal EurPerUsd, decimal UahPerUsd, DateTimeOffset CheckedAt)
{
    public decimal PerUsd(InventoryCurrency currency) => currency switch
    {
        InventoryCurrency.Eur => EurPerUsd,
        InventoryCurrency.Uah => UahPerUsd,
        _ => 1m
    };
}

/// <summary>How the last inventory read of one Steam account and game went.</summary>
public enum InventoryStatus { Ok = 0, Private = 1, Failed = 2 }

/// <summary>
/// One kind of item in a Steam account's inventory: <see cref="MarketHashName"/> is the Steam Community Market's name of
/// it, <see cref="Count"/> how many the account holds. Items that can't be sold on the market are worth nothing here.
/// </summary>
public sealed record InventoryItem(string SteamId, InventoryGame Game, string MarketHashName, string Name, string? IconUrl, int Count, bool Marketable);

/// <summary>When one Steam account's inventory of one game was last read, and how it went.</summary>
public sealed record InventoryScan(string SteamId, InventoryGame Game, InventoryStatus Status, DateTimeOffset CheckedAt, int ItemCount);

/// <summary>
/// The market price of one item in US dollars, as of <see cref="CheckedAt"/>: the lowest listing (or the median sale when
/// there is no listing); null when Steam has no price for it.
/// </summary>
public sealed record MarketPrice(InventoryGame Game, string MarketHashName, decimal? Price, DateTimeOffset CheckedAt);

/// <summary>A member's inventory value on one UTC day (the last value counted that day).</summary>
public sealed record InventorySnapshot(ulong UserId, DateOnly Day, decimal Cs2, decimal Dota2)
{
    public decimal Total => Cs2 + Dota2;
}

/// <summary>
/// A price alert: a DM when <see cref="MarketHashName"/> sells for <see cref="Target"/> or less. <see cref="NotifiedAt"/>
/// is set when the DM went out; it's cleared once the price goes back above the target, so the next drop is told again.
/// <see cref="GuildId"/> is the server it was set on, for the dashboard bell.
/// </summary>
public sealed record PriceWatch(Guid Id, ulong UserId, ulong GuildId, InventoryGame Game, string MarketHashName, decimal Target,
    DateTimeOffset CreatedAt, DateTimeOffset? NotifiedAt)
{
    /// <summary>The currency <see cref="Target"/> is in: the member's choice when they set the alert.</summary>
    public InventoryCurrency Currency { get; init; } = InventoryCurrency.Usd;
}

/// <summary>Steam inventories, market prices, daily values, sharing choices and price alerts.</summary>
public interface IInventoryStore
{
    /// <summary>Replaces the items of one account and game with a fresh read (items are kept as they were when the read failed).</summary>
    Task SaveScanAsync(InventoryScan scan, IReadOnlyCollection<InventoryItem>? items, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<InventoryScan>> ScansAsync(IReadOnlyCollection<string> steamIds, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<InventoryItem>> ItemsAsync(IReadOnlyCollection<string> steamIds, CancellationToken cancellationToken = default);

    /// <summary>Drops the items and reads of Steam accounts no longer linked.</summary>
    Task ForgetAccountsAsync(IReadOnlyCollection<string> keepSteamIds, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<MarketPrice>> PricesAsync(CancellationToken cancellationToken = default);

    Task SavePriceAsync(MarketPrice price, CancellationToken cancellationToken = default);

    Task SaveSnapshotAsync(InventorySnapshot snapshot, CancellationToken cancellationToken = default);

    /// <summary>Daily values of these members since a day, oldest first.</summary>
    Task<IReadOnlyList<InventorySnapshot>> SnapshotsAsync(IReadOnlyCollection<ulong> userIds, DateOnly since, CancellationToken cancellationToken = default);

    /// <summary>Members who let others see their inventory value.</summary>
    Task<IReadOnlySet<ulong>> SharedAsync(CancellationToken cancellationToken = default);

    Task SetSharedAsync(ulong userId, bool isShared, CancellationToken cancellationToken = default);

    /// <summary>The currency a member picked (US dollars until they pick one).</summary>
    Task<InventoryCurrency> CurrencyAsync(ulong userId, CancellationToken cancellationToken = default);

    Task SetCurrencyAsync(ulong userId, InventoryCurrency currency, CancellationToken cancellationToken = default);

    /// <summary>The last exchange rates, or null before the first ones came.</summary>
    Task<ExchangeRates?> RatesAsync(CancellationToken cancellationToken = default);

    Task SaveRatesAsync(ExchangeRates rates, CancellationToken cancellationToken = default);

    /// <summary>
    /// Pictures (Steam icon hashes or addresses) of items looked up on the market, for price alerts on items nobody holds;
    /// an empty text means the market had no picture.
    /// </summary>
    Task<IReadOnlyDictionary<(InventoryGame Game, string MarketHashName), string>> IconsAsync(CancellationToken cancellationToken = default);

    Task SaveIconAsync(InventoryGame game, string marketHashName, string icon, CancellationToken cancellationToken = default);

    /// <summary>Price alerts of one member, or of everyone when <paramref name="userId"/> is null.</summary>
    Task<IReadOnlyList<PriceWatch>> WatchesAsync(ulong? userId, CancellationToken cancellationToken = default);

    Task SaveWatchAsync(PriceWatch watch, CancellationToken cancellationToken = default);

    Task<bool> RemoveWatchAsync(ulong userId, Guid id, CancellationToken cancellationToken = default);
}

/// <summary>What Steam said about one item's price.</summary>
public enum PriceLookupStatus { Ok, NoPrice, RateLimited, Failed }

public sealed record PriceLookup(PriceLookupStatus Status, decimal? Price);

/// <summary>An item's picture from its market page: a Steam icon hash, or null when it has none.</summary>
public sealed record IconLookup(PriceLookupStatus Status, string? Icon);

/// <summary>A read of one account's inventory of one game.</summary>
public sealed record InventoryRead(InventoryStatus Status, IReadOnlyList<InventoryItem> Items, bool RateLimited = false);

/// <summary>
/// The Steam Community: public inventories and Steam Community Market prices. Both are rate-limited by Steam, so the
/// implementation spaces its calls out; callers should still ask only for what's due.
/// </summary>
public interface ISteamMarket
{
    Task<InventoryRead> GetInventoryAsync(string steamId, InventoryGame game, CancellationToken cancellationToken);

    Task<PriceLookup> GetPriceAsync(InventoryGame game, string marketHashName, CancellationToken cancellationToken);

    /// <summary>An item's picture from its market listings; counted against the same limit as prices.</summary>
    Task<IconLookup> GetIconAsync(InventoryGame game, string marketHashName, CancellationToken cancellationToken);
}

/// <summary>Daily exchange rates for showing US dollar prices in euros and hryvnias.</summary>
public interface IExchangeRateSource
{
    /// <summary>Today's rates, or null when they can't be read.</summary>
    Task<ExchangeRates?> GetAsync(CancellationToken cancellationToken);
}
