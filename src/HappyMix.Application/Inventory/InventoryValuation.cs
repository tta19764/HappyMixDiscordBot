using System.Globalization;
using HappyMix.Application.Abstractions.Inventory;

namespace HappyMix.Application.Inventory;

/// <summary>One kind of item across a member's Steam accounts, with its market price (null when not known or not sellable).</summary>
public sealed record ValuedItem(InventoryGame Game, string MarketHashName, string Name, string? IconUrl, int Count, bool Marketable, decimal? Unit)
{
    public decimal Total => (Unit ?? 0) * Count;

    /// <summary>Steam's tags of the item, for the game item search.</summary>
    public IReadOnlyList<ItemTag> Tags { get; init; } = [];

    /// <summary>How the price of a single item was made up; null for prices by name only.</summary>
    public ItemPricing? Pricing { get; init; }

    /// <summary>Each copy whose float or stickers are known, when they are listed together.</summary>
    public IReadOnlyList<ItemPiece> Copies { get; init; } = [];

    /// <summary>The item with its name in the catalog's language and its tags.</summary>
    public ValuedItem In(ItemCatalog catalog) => this with
    {
        Name = catalog.NameOf(Game, MarketHashName, Name),
        Tags = catalog.TagsOf(Game, MarketHashName)
    };
}

/// <summary>
/// A single item with the lowest price of its kind, the cheapest listing with a float as good (null when not asked yet), and
/// what the things attached to it cost on their own. Those aren't in the item's price: no source tells what they add to it.
/// </summary>
public sealed record ItemPricing(ItemPiece Piece, decimal? Lowest, FloatPrice? ByFloat, IReadOnlyList<PricedExtra> Extras);

/// <param name="Price">What it costs new; null when nobody sells it.</param>
public sealed record PricedExtra(ItemExtra Extra, decimal? Price);

/// <summary>What a member's items are worth: per game, and how many sellable items have no price yet.</summary>
/// <summary>Why an item waits for a price: someone's alert, never priced, or a price older than a day.</summary>
public enum PriceReason { Alert, New, Old }

/// <summary>An item waiting for its price, with when it was last priced.</summary>
public sealed record QueuedPrice(InventoryGame Game, string MarketHashName, PriceReason Reason, DateTimeOffset? CheckedAt);

public sealed record InventoryValue(decimal Cs2, decimal Dota2, int Unpriced, IReadOnlyList<ValuedItem> Items)
{
    public decimal Total => Cs2 + Dota2;
    public decimal Of(InventoryGame game) => game == InventoryGame.Cs2 ? Cs2 : Dota2;
}

/// <summary>Pricing rules: reading Steam's price text, adding up inventories, what to price next, and when to send an alert.</summary>
public static class InventoryValuation
{
    /// <summary>How often an account's inventory is read again (sooner after a failed read).</summary>
    public static readonly TimeSpan ScanAge = TimeSpan.FromHours(12);
    public static readonly TimeSpan FailedScanAge = TimeSpan.FromHours(1);
    /// <summary>How old an inventory item's price may be; prices of items with an alert are kept fresher.</summary>
    public static readonly TimeSpan PriceAge = TimeSpan.FromHours(24);
    public static readonly TimeSpan WatchedPriceAge = TimeSpan.FromHours(1);
    /// <summary>Steam calls one refresh may make; the job runs every 10 minutes, so about 120 prices an hour at most.</summary>
    public const int ScansPerRun = 6;
    /// <summary>Reads for item names in Ukrainian and Russian, made only with what's left of <see cref="ScansPerRun"/>.</summary>
    public static readonly string[] Languages = ["uk", "ru"];
    public const int PricesPerRun = 20;
    public const int IconsPerRun = 5;
    public static readonly TimeSpan RatesAge = TimeSpan.FromHours(12);
    public const int MaxWatches = 25;
    public const decimal MaxTarget = 100_000m;
    public const int HistoryDays = 90;

    public static readonly InventoryGame[] Games = [InventoryGame.Cs2, InventoryGame.Dota2];

    /// <summary>
    /// A price as Steam writes it ("$1,234.56", "0,03€", "12.50") or as a person types it, in the currency's units; null
    /// when it isn't a price. The last '.' or ',' followed by one or two digits is the decimal point.
    /// </summary>
    public static decimal? ParsePrice(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return null;
        var kept = new string(text.Where(c => char.IsAsciiDigit(c) || c is '.' or ',').ToArray()).Trim('.', ',');
        if (kept.Length == 0 || !kept.Any(char.IsAsciiDigit))
            return null;
        int point = kept.LastIndexOfAny(['.', ',']);
        string whole = kept, fraction = "";
        if (point >= 0 && kept.Length - point - 1 is 1 or 2)
        {
            whole = kept[..point];
            fraction = kept[(point + 1)..];
        }
        whole = whole.Replace(".", "", StringComparison.Ordinal).Replace(",", "", StringComparison.Ordinal);
        return decimal.TryParse(whole.Length == 0 ? "0" : whole + (fraction.Length > 0 ? "." + fraction : ""), NumberStyles.AllowDecimalPoint,
            CultureInfo.InvariantCulture, out decimal value) ? value : null;
    }

    private static (InventoryGame, string) Key(InventoryGame game, string name) => (game, name);

    /// <summary>Adds up a member's items (from all their accounts) at the known prices, most valuable first.</summary>
    public static InventoryValue Value(IEnumerable<InventoryItem> items, IEnumerable<MarketPrice> prices)
    {
        var priceOf = new Dictionary<(InventoryGame, string), decimal?>();
        foreach (var price in prices)
            priceOf[Key(price.Game, price.MarketHashName)] = price.Price;
        var valued = items.GroupBy(item => Key(item.Game, item.MarketHashName)).Select(group =>
            {
                var first = group.First();
                bool marketable = group.Any(item => item.Marketable);
                decimal? unit = marketable ? priceOf.GetValueOrDefault(group.Key) : null;
                return new ValuedItem(first.Game, first.MarketHashName, first.Name, first.IconUrl, group.Sum(item => item.Count), marketable, unit);
            })
            .OrderByDescending(item => item.Total).ThenByDescending(item => item.Count).ThenBy(item => item.Name, StringComparer.CurrentCultureIgnoreCase)
            .ToArray();
        return new InventoryValue(valued.Where(item => item.Game == InventoryGame.Cs2).Sum(item => item.Total),
            valued.Where(item => item.Game == InventoryGame.Dota2).Sum(item => item.Total),
            valued.Where(item => item.Marketable && item.Unit is null).Sum(item => item.Count), valued);
    }

    /// <summary>Item list filters by state: every item, ones with a price, sellable ones with no price yet, or ones that can't be sold.</summary>
    public static readonly string[] Shows = ["all", "priced", "unpriced", "unsellable"];

    /// <summary>
    /// Items of one game (null: both), whose name contains <paramref name="search"/>, in one <see cref="Shows"/> state, and
    /// worth at least <paramref name="minUnitUsd"/> each (items with no price don't pass a minimum), leaving out items that
    /// can't be sold when <paramref name="hideUnsellable"/> is set.
    /// </summary>
    public static IEnumerable<ValuedItem> Filter(IEnumerable<ValuedItem> items, InventoryGame? game, string? search, string? show, decimal? minUnitUsd,
        bool hideUnsellable = false)
    {
        string? text = string.IsNullOrWhiteSpace(search) ? null : search.Trim();
        string[] words = text is null ? [] : Words(text);
        return items.Where(item => (game is null || item.Game == game)
            && (text is null || NameMatches(item.Name, text, words) || NameMatches(item.MarketHashName, text, words))
            && show switch
            {
                "priced" => item.Unit is not null,
                "unpriced" => item.Marketable && item.Unit is null,
                "unsellable" => !item.Marketable,
                _ => true
            }
            && (minUnitUsd is not { } min || item.Unit is { } unit && unit >= min)
            && (!hideUnsellable || item.Marketable));
    }

    /// <summary>
    /// Whether a name has every searched word at the start of one of its words ("ak" finds "AK-47", not "StatTrak"); a
    /// search of symbols only ("★") is looked for anywhere.
    /// </summary>
    private static bool NameMatches(string name, string text, string[] words) => words.Length == 0
        ? name.Contains(text, StringComparison.CurrentCultureIgnoreCase)
        : words.All(word => Words(name).Any(part => part.StartsWith(word, StringComparison.CurrentCultureIgnoreCase)));

    private static string[] Words(string text) => text.Split(text.Where(c => !char.IsLetterOrDigit(c)).Distinct().ToArray(), StringSplitOptions.RemoveEmptyEntries);

    /// <summary>Item list orders: total value (the default), price of one, how many, name, or cheapest first.</summary>
    public static readonly string[] Sorts = ["value", "price", "count", "name", "cheap"];

    /// <summary>
    /// Items in a list order. Items without a price go last in the value and price orders, and first in "cheap" only when
    /// they can't be sold (unknown prices stay last there too); ties go by name.
    /// </summary>
    public static IEnumerable<ValuedItem> Sort(IEnumerable<ValuedItem> items, string? sort)
    {
        var byName = StringComparer.CurrentCultureIgnoreCase;
        return sort switch
        {
            "price" => items.OrderBy(item => item.Unit is null).ThenByDescending(item => item.Unit ?? 0).ThenBy(item => item.Name, byName),
            "count" => items.OrderByDescending(item => item.Count).ThenByDescending(item => item.Total).ThenBy(item => item.Name, byName),
            "name" => items.OrderBy(item => item.Name, byName),
            "cheap" => items.OrderBy(item => item.Marketable && item.Unit is null).ThenBy(item => item.Total).ThenBy(item => item.Name, byName),
            _ => items.OrderBy(item => item.Unit is null).ThenByDescending(item => item.Total).ThenByDescending(item => item.Count)
                .ThenBy(item => item.Name, byName)
        };
    }

    /// <summary>
    /// The items whose price to ask Steam for next: watched items with no price or one older than an hour, then sellable
    /// inventory items never priced, then those whose price is older than a day, oldest first.
    /// </summary>
    public static IReadOnlyList<(InventoryGame Game, string MarketHashName)> DuePrices(IEnumerable<InventoryItem> items, IEnumerable<PriceWatch> watches,
        IEnumerable<MarketPrice> prices, DateTimeOffset now, int limit = PricesPerRun) =>
        PriceQueue(items, watches, prices, now).Take(limit).Select(entry => (entry.Game, entry.MarketHashName)).ToArray();

    /// <summary>Every item waiting for a price, in the order the refresh asks Steam (see <see cref="DuePrices"/>).</summary>
    public static IReadOnlyList<QueuedPrice> PriceQueue(IEnumerable<InventoryItem> items, IEnumerable<PriceWatch> watches,
        IEnumerable<MarketPrice> prices, DateTimeOffset now)
    {
        var checkedAt = prices.ToDictionary(price => Key(price.Game, price.MarketHashName), price => price.CheckedAt);
        DateTimeOffset? Checked((InventoryGame, string) key) => checkedAt.TryGetValue(key, out var at) ? at : null;
        var watched = watches.Select(watch => Key(watch.Game, watch.MarketHashName)).Distinct()
            .Where(key => Checked(key) is not { } at || now - at >= WatchedPriceAge)
            .OrderBy(key => Checked(key) ?? DateTimeOffset.MinValue)
            .Select(key => new QueuedPrice(key.Item1, key.Item2, PriceReason.Alert, Checked(key)));
        var owned = items.Where(item => item.Marketable).Select(item => Key(item.Game, item.MarketHashName)).Distinct()
            .Where(key => Checked(key) is not { } at || now - at >= PriceAge)
            .OrderBy(key => Checked(key) ?? DateTimeOffset.MinValue)
            .Select(key => new QueuedPrice(key.Item1, key.Item2, Checked(key) is null ? PriceReason.New : PriceReason.Old, Checked(key)));
        return watched.Concat(owned).DistinctBy(entry => (entry.Game, entry.MarketHashName)).ToArray();
    }

    /// <summary>Whether an account's inventory of a game is due a new read.</summary>
    public static bool ScanDue(InventoryScan? scan, DateTimeOffset now) =>
        scan is null || now - scan.CheckedAt >= (scan.Status == InventoryStatus.Failed ? FailedScanAge : ScanAge);

    /// <summary>A US dollar amount in another currency, rounded to cents; null when that needs rates and there are none yet.</summary>
    public static decimal? Convert(decimal usd, InventoryCurrency currency, ExchangeRates? rates) => currency == InventoryCurrency.Usd ? usd
        : rates is null ? null : Math.Round(usd * rates.PerUsd(currency), 2, MidpointRounding.AwayFromZero);

    /// <summary>
    /// An alert goes out once when the price (in US dollars, converted to the alert's currency) is at or under the target;
    /// it's armed again when the price rises above it. Without rates, alerts in other currencies wait.
    /// </summary>
    public static bool ShouldAlert(PriceWatch watch, decimal? usdPrice, ExchangeRates? rates = null) =>
        usdPrice is { } usd && Convert(usd, watch.Currency, rates) is { } value && value <= watch.Target && watch.NotifiedAt is null;

    public static bool ShouldRearm(PriceWatch watch, decimal? usdPrice, ExchangeRates? rates = null) =>
        usdPrice is { } usd && Convert(usd, watch.Currency, rates) is { } value && value > watch.Target && watch.NotifiedAt is not null;

    /// <summary>How much the total changed since <paramref name="days"/> days before the newest snapshot; null without an older one.</summary>
    public static decimal? Change(IReadOnlyList<InventorySnapshot> history, int days)
    {
        if (history.Count == 0)
            return null;
        var last = history[^1];
        var before = history.LastOrDefault(snapshot => snapshot.Day <= last.Day.AddDays(-days));
        return before is null ? null : last.Total - before.Total;
    }

    /// <summary>The Steam Community Market page of an item.</summary>
    public static string MarketUrl(InventoryGame game, string marketHashName) =>
        $"https://steamcommunity.com/market/listings/{(int)game}/{Uri.EscapeDataString(marketHashName)}";

    /// <summary>CSFloat's listings of a CS2 item.</summary>
    public static string CsFloatUrl(string marketHashName) => $"https://csfloat.com/search?market_hash_name={Uri.EscapeDataString(marketHashName)}";

    /// <summary>
    /// The items at CSFloat's prices instead; one it doesn't list has no price. Items in <paramref name="pieces"/> are listed
    /// one by one, each at the cheapest listing with a float as good when it's known, else at the lowest price of its kind.
    /// </summary>
    public static IEnumerable<ValuedItem> At(CsFloatPriceList list, IEnumerable<ValuedItem> items, IEnumerable<ItemPiece> pieces, IEnumerable<FloatPrice> byFloat)
    {
        var piecesOf = pieces.ToLookup(piece => piece.MarketHashName, StringComparer.Ordinal);
        var floats = byFloat.ToDictionary(price => (price.MarketHashName, (double?)price.Wear));
        foreach (var item in items)
        {
            decimal? lowest = item.Marketable && item.Game == InventoryGame.Cs2 && list.Prices.TryGetValue(item.MarketHashName, out decimal price) ? price : null;
            var single = item.Game == InventoryGame.Cs2 ? piecesOf[item.MarketHashName].Take(item.Count).ToArray() : [];
            foreach (var piece in single)
            {
                var asGood = item.Marketable ? floats.GetValueOrDefault((piece.MarketHashName, piece.Wear)) : null;
                yield return item with
                {
                    Count = 1, Unit = asGood?.Price ?? lowest,
                    Pricing = new ItemPricing(piece, lowest, asGood, piece.Extras.Select(extra =>
                        new PricedExtra(extra, list.Prices.TryGetValue(extra.MarketName, out decimal own) ? own : null)).ToArray())
                };
            }
            if (item.Count > single.Length)
                yield return item with { Count = item.Count - single.Length, Unit = lowest };
        }
    }

    /// <summary>The items with what is known about each CS2 copy; the prices stay.</summary>
    public static IEnumerable<ValuedItem> WithCopies(IEnumerable<ValuedItem> items, IEnumerable<ItemPiece> pieces)
    {
        var piecesOf = pieces.ToLookup(piece => piece.MarketHashName, StringComparer.Ordinal);
        return items.Select(item => item.Game == InventoryGame.Cs2
            ? item with { Copies = piecesOf[item.MarketHashName].Take(item.Count).OrderBy(piece => piece.Wear).ToArray() } : item);
    }

    /// <summary>A CSFloat listing.</summary>
    public static string ListingUrl(string id) => $"https://csfloat.com/item/{Uri.EscapeDataString(id)}";

    /// <summary>Opens an item in the game to look at it.</summary>
    public static string InspectUrl(string certificate) => $"steam://run/730//+csgo_econ_action_preview%20{certificate}";

    /// <summary>A Steam item picture at a given size from its icon hash (an address is kept as it is).</summary>
    public static string? IconUrl(string? icon, int size = 96) => icon switch
    {
        null or "" => null,
        _ when icon.StartsWith('/') || icon.StartsWith("https://", StringComparison.Ordinal) => icon,
        _ => $"https://community.cloudflare.steamstatic.com/economy/image/{Uri.EscapeDataString(icon)}/{size}fx{size}f"
    };
}
