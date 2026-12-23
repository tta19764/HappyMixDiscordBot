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
public sealed record InventoryItem(string SteamId, InventoryGame Game, string MarketHashName, string Name, string? IconUrl, int Count, bool Marketable)
{
    /// <summary>Steam's tags of the item (hero, rarity, exterior…), as read; not kept with the account's items.</summary>
    public IReadOnlyList<ItemTag> Tags { get; init; } = [];

    /// <summary>The copies that differ from each other, as read; kept apart (<see cref="IInventoryStore.PiecesAsync"/>).</summary>
    public IReadOnlyList<ItemPiece> Pieces { get; init; } = [];
}

/// <summary>What can be put on a CS2 item. The names are how their market names start.</summary>
public enum ExtraKind { Sticker, Patch, Charm }

/// <param name="MarketName">Its own name on the market, such as "Sticker | Crown (Foil)".</param>
/// <param name="Scraped">How much of a sticker is scratched off: 0 is new, 1 all of it.</param>
public sealed record ItemExtra(ExtraKind Kind, string MarketName, double Scraped, string? ImageUrl);

/// <summary>One CS2 item with a float (its <paramref name="Wear"/>: 0 is the least worn) or something attached.</summary>
public sealed record ItemPiece(string AssetId, string MarketHashName, double? Wear, int? Pattern, IReadOnlyList<ItemExtra> Extras)
{
    /// <summary>Steam's "Item Certificate", which opens the item in the game.</summary>
    public string? Certificate { get; init; }
}

/// <summary>
/// One Steam tag of a kind of item: its category ("Hero", "Rarity", "Exterior"…) and value, both Steam's internal names,
/// which are the same in every language.
/// </summary>
public sealed record ItemTag(string Category, string Value);

/// <summary>
/// What Steam calls a tag value in one <paramref name="Language"/> ("en", "uk" or "ru"); a <paramref name="Value"/> of ""
/// names the category itself. <paramref name="Color"/> is Steam's colour of the value (rarities have one), as "rrggbb".
/// </summary>
public sealed record TagName(InventoryGame Game, string Category, string Value, string Language, string Name, string? Color);

/// <summary>An item kind seen in any linked inventory: the catalog price alerts are picked from.</summary>
public sealed record KnownItem(InventoryGame Game, string MarketHashName, string Name, string? IconUrl, bool Marketable);

/// <summary>
/// Steam's tags of every known kind of item, and the names of items and tags in one language (falling back to English).
/// </summary>
public sealed record ItemCatalog(IReadOnlyDictionary<(InventoryGame Game, string MarketHashName), IReadOnlyList<ItemTag>> Tags,
    IReadOnlyDictionary<(InventoryGame Game, string MarketHashName), string> Names,
    IReadOnlyDictionary<(InventoryGame Game, string Category, string Value), TagName> TagNames)
{
    public static readonly ItemCatalog Empty = new(new Dictionary<(InventoryGame, string), IReadOnlyList<ItemTag>>(),
        new Dictionary<(InventoryGame, string), string>(), new Dictionary<(InventoryGame, string, string), TagName>());

    public IReadOnlyList<ItemTag> TagsOf(InventoryGame game, string marketHashName) => Tags.GetValueOrDefault((game, marketHashName)) ?? [];

    /// <summary>The item's name in the catalog's language, or <paramref name="fallback"/> (its English name).</summary>
    public string NameOf(InventoryGame game, string marketHashName, string fallback) => Names.GetValueOrDefault((game, marketHashName)) ?? fallback;

    public string TagLabel(InventoryGame game, string category, string value) => TagNames.GetValueOrDefault((game, category, value))?.Name ?? value;

    public string CategoryLabel(InventoryGame game, string category) => TagNames.GetValueOrDefault((game, category, ""))?.Name ?? category;

    public string? TagColor(InventoryGame game, string category, string value) => TagNames.GetValueOrDefault((game, category, value))?.Color;
}

/// <summary>When one Steam account's inventory of one game was last read, and how it went.</summary>
public sealed record InventoryScan(string SteamId, InventoryGame Game, InventoryStatus Status, DateTimeOffset CheckedAt, int ItemCount);

/// <summary>
/// The market price of one item in US dollars, as of <see cref="CheckedAt"/>: the lowest listing (or the median sale when
/// there is no listing); null when Steam has no price for it.
/// </summary>
public sealed record MarketPrice(InventoryGame Game, string MarketHashName, decimal? Price, DateTimeOffset CheckedAt);

/// <summary>The last price of an item on one UTC day, in US dollars.</summary>
public sealed record ItemPriceDay(InventoryGame Game, string MarketHashName, DateOnly Day, decimal Price);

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

    /// <summary>The CS2 items of these accounts with a float or something attached, one by one.</summary>
    Task<IReadOnlyList<ItemPiece>> PiecesAsync(IReadOnlyCollection<string> steamIds, CancellationToken cancellationToken = default);

    /// <summary>What CSFloat asks for items with a float as good, for every item asked so far.</summary>
    Task<IReadOnlyList<FloatPrice>> FloatPricesAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Sellable items whose price by float was never read, then those read before <paramref name="before"/>, oldest first.
    /// Prices of items nobody has any more are dropped.
    /// </summary>
    Task<IReadOnlyList<FloatPrice>> DueFloatPricesAsync(DateTimeOffset before, int limit, CancellationToken cancellationToken = default);

    Task SaveFloatPriceAsync(FloatPrice price, CancellationToken cancellationToken = default);

    /// <summary>Drops the items and reads of Steam accounts no longer linked.</summary>
    Task ForgetAccountsAsync(IReadOnlyCollection<string> keepSteamIds, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<MarketPrice>> PricesAsync(CancellationToken cancellationToken = default);

    /// <summary>Keeps the price as the item's current one and as that day's.</summary>
    Task SavePriceAsync(MarketPrice price, CancellationToken cancellationToken = default);

    /// <summary>What these items (by market name) cost on each day since <paramref name="since"/>, oldest first.</summary>
    Task<IReadOnlyList<ItemPriceDay>> PriceDaysAsync(IReadOnlyCollection<string> marketHashNames, DateOnly since, CancellationToken cancellationToken = default);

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

    /// <summary>
    /// Keeps what one inventory read in <paramref name="language"/> told about its kinds of items: their tags (from English
    /// reads), their names (from other languages) and the tags' names in that language.
    /// </summary>
    Task SaveCatalogAsync(InventoryGame game, string language, IReadOnlyCollection<InventoryItem> items, IReadOnlyCollection<TagName> tagNames,
        CancellationToken cancellationToken = default);

    /// <summary>Tags of all known items, with item and tag names in <paramref name="language"/> where Steam gave them.</summary>
    Task<ItemCatalog> CatalogAsync(string language, CancellationToken cancellationToken = default);

    /// <summary>Every kind of item in any read inventory.</summary>
    Task<IReadOnlyList<KnownItem>> KnownItemsAsync(CancellationToken cancellationToken = default);

    /// <summary>Kinds of items that have no name in <paramref name="language"/> yet, per account and game.</summary>
    Task<IReadOnlyList<(string SteamId, InventoryGame Game)>> UntranslatedAsync(string language, CancellationToken cancellationToken = default);

    /// <summary>When each account's inventory was last read for names in another language than English.</summary>
    Task<IReadOnlyDictionary<(string SteamId, InventoryGame Game, string Language), DateTimeOffset>> LanguageScansAsync(CancellationToken cancellationToken = default);

    Task SaveLanguageScanAsync(string steamId, InventoryGame game, string language, DateTimeOffset at, CancellationToken cancellationToken = default);
}

/// <summary>What Steam said about one item's price.</summary>
public enum PriceLookupStatus { Ok, NoPrice, RateLimited, Failed }

public sealed record PriceLookup(PriceLookupStatus Status, decimal? Price);

/// <summary>An item's picture from its market page: a Steam icon hash, or null when it has none.</summary>
public sealed record IconLookup(PriceLookupStatus Status, string? Icon);

/// <summary>A read of one account's inventory of one game.</summary>
public sealed record InventoryRead(InventoryStatus Status, IReadOnlyList<InventoryItem> Items, bool RateLimited = false)
{
    /// <summary>What the read's language calls the categories and values of its items' tags.</summary>
    public IReadOnlyList<TagName> TagNames { get; init; } = [];
}

/// <summary>
/// The Steam Community: public inventories and Steam Community Market prices. Both are rate-limited by Steam, so the
/// implementation spaces its calls out; callers should still ask only for what's due.
/// </summary>
public interface ISteamMarket
{
    /// <summary>
    /// An account's inventory of a game, with item and tag names in <paramref name="language"/> ("en", "uk" or "ru"); the
    /// market names stay English.
    /// </summary>
    Task<InventoryRead> GetInventoryAsync(string steamId, InventoryGame game, string language, CancellationToken cancellationToken);

    Task<PriceLookup> GetPriceAsync(InventoryGame game, string marketHashName, CancellationToken cancellationToken);

    /// <summary>An item's picture from its market page; counted against the same limit as prices.</summary>
    Task<IconLookup> GetIconAsync(InventoryGame game, string marketHashName, CancellationToken cancellationToken);
}

/// <summary>Daily exchange rates for showing US dollar prices in euros and hryvnias.</summary>
public interface IExchangeRateSource
{
    /// <summary>Today's rates, or null when they can't be read.</summary>
    Task<ExchangeRates?> GetAsync(CancellationToken cancellationToken);
}
