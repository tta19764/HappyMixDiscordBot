using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Inventory;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;

namespace HappyMix.Api.Controllers;

/// <summary>The currency amounts are in. <paramref name="Shown"/> is US dollars until the first exchange rates came.</summary>
/// <param name="RatesAt">When the rates are from, if amounts were converted.</param>
public sealed record MoneyIn(InventoryCurrency Chosen, InventoryCurrency Shown, DateTimeOffset? RatesAt);

/// <summary>What the items were worth at the end of a day.</summary>
public sealed record ValueDay(DateOnly Day, decimal Total, decimal Cs2, decimal Dota2);

public sealed record ValueChanges(decimal? Day, decimal? Week, decimal? Month);

public sealed record SteamItemTag(string Category, string Value, string Label);

/// <param name="MarketName">The item's English name on the Steam Market; <paramref name="Name"/> is in the reader's language.</param>
/// <param name="Price">The price of one; null when it isn't known yet or the item can't be sold.</param>
/// <param name="Color">Steam's colour of the item's rarity, as rrggbb.</param>
/// <param name="HasAlert">The reader has a price alert for the item.</param>
public sealed record SteamItem(InventoryGame Game, string MarketName, string Name, string Url, string? ImageUrl, int Count, bool Sellable, decimal? Price, decimal Total,
    string? Color, IReadOnlyList<SteamItemTag> Tags, bool HasAlert)
{
    /// <summary>What tells this very item from others of its kind; only at CSFloat's prices.</summary>
    public ExactItem? Exact { get; init; }

    /// <summary>Several copies listed together, each with what is known about it, the best float first.</summary>
    public IReadOnlyList<ExactItem> Copies { get; init; } = [];
}

/// <param name="Id">Steam's number of this very item.</param>
/// <param name="Wear">The float: 0 is the least worn.</param>
/// <param name="Lowest">The lowest price of any item of its kind.</param>
/// <param name="ByFloat">The cheapest listing with this float or a lower one; null when CSFloat wasn't asked yet.</param>
/// <param name="InspectUrl">Opens the item in the game.</param>
/// <param name="ViewerUrl">A frame with the item in 3D; null when the viewer isn't set up.</param>
/// <param name="Attached">What is on the item. It isn't in the item's price.</param>
public sealed record ExactItem(string Id, double? Wear, int? Pattern, decimal? Lowest, AsGoodListing? ByFloat, string? InspectUrl, string? ViewerUrl, IReadOnlyList<AttachedItem> Attached);

/// <param name="Price">Null when nobody sells one.</param>
public sealed record AsGoodListing(decimal? Price, string? Url, DateTimeOffset CheckedAt);

/// <param name="Price">What it costs on its own, new; null when nobody sells it or the prices are Steam's.</param>
/// <param name="Scraped">How much of a sticker is scratched off, in percent.</param>
public sealed record AttachedItem(ExtraKind Kind, string Name, string? ImageUrl, decimal? Price, int Scraped);

public sealed record AccountCheck(InventoryGame Game, InventoryStatus? Status, int Items, DateTimeOffset? CheckedAt);

/// <param name="Counted">Proven to be the member's by signing in with Steam.</param>
/// <param name="TradeUrl">Steam's page of a new trade offer to its owner; null when they gave no trade link.</param>
public sealed record InventorySteamAccount(string Id, string Name, bool IsMain, bool Counted, IReadOnlyList<AccountCheck> Checks, string? TradeUrl);

/// <param name="Unpriced">Sellable items that have no price yet, so the value is still growing.</param>
/// <param name="Alerts">How many price alerts the reader has; none on someone else's inventory.</param>
/// <param name="FloatPrices">CSFloat's prices are by float; without a CSFloat key they are the lowest of each kind.</param>
public sealed record InventorySummary(ulong UserId, bool IsMine, bool SharesValue, MoneyIn Money, decimal Total, decimal Cs2, decimal Dota2, int Cs2Items, int Dota2Items, int Unpriced,
    ValueChanges Changes, IReadOnlyList<ValueDay> History, IReadOnlyList<SteamItem> Best, IReadOnlyList<InventorySteamAccount> Accounts, int Alerts, bool FloatPrices);

public enum ItemState { All, Sellable, Priced, Unpriced, Unsellable }

public enum ItemOrder { Value, Price, Count, Name, Cheap }

/// <summary>What a list of items is narrowed to.</summary>
public sealed record ItemFilter
{
    public InventoryGame? Game { get; init; }
    [MaxLength(100)] public string? Search { get; init; }
    public ItemState Show { get; init; }
    /// <summary>The lowest price of one, in the shown currency.</summary>
    [Range(0, 1e9)] public decimal? Min { get; init; }
    public ItemOrder Sort { get; init; }
    /// <summary>Steam's tags as Category:Value, only together with a game.</summary>
    [MaxLength(ItemSearch.MaxPicked)] public string[]? Tags { get; init; }
    [Range(1, 10_000)] public int Page { get; init; } = 1;
    /// <summary>Whose prices to show. CSFloat's are only for one's CS2 items; any other list has Steam's.</summary>
    public PriceSource Prices { get; init; }
}

/// <param name="Total">What the matching items with it are worth together.</param>
/// <param name="ImageUrl">The hero, or the most valuable item with it.</param>
public sealed record ItemFacetValue(string Value, string Label, int Count, string? Color, decimal Total, string? ImageUrl);

public sealed record ItemFacet(string Category, string Label, IReadOnlyList<ItemFacetValue> Values);

/// <param name="Kinds">How many different items match; <paramref name="Pieces"/> with every copy.</param>
/// <param name="Prices">Whose prices these are: Steam's when CSFloat didn't answer.</param>
/// <param name="PricesAt">When CSFloat's prices were read; Steam's are each read at another time.</param>
public sealed record ItemPage(MoneyIn Money, IReadOnlyList<SteamItem> Items, int Kinds, int Pieces, decimal Total, bool HasMore, IReadOnlyList<ItemFacet> Facets,
    PriceSource Prices, DateTimeOffset? PricesAt);

/// <param name="Before">The price of one on <paramref name="Since"/>; <paramref name="Now"/> on the last check.</param>
/// <param name="Total">What it changed for every copy together, in the shown currency.</param>
public sealed record ItemChange(SteamItem Item, decimal Before, decimal Now, decimal Total, decimal Percent, DateOnly Since);

public enum ChangeOrder { Money, Percent }

/// <param name="Up">What the items that became more expensive added; <paramref name="Down"/> what the others lost, as a negative number.</param>
/// <param name="Same">How many kinds cost the same; <paramref name="Waiting"/> how many have only one day of prices so far.</param>
/// <param name="KeptSince">The first day with prices, when that is later than the period starts.</param>
/// <param name="Risers">The biggest changes, at most 50; <paramref name="Rose"/> says how many there are.</param>
public sealed record ItemChanges(MoneyIn Money, decimal Up, decimal Down, int Rose, int Fell, int Same, int Waiting, DateOnly? KeptSince,
    IReadOnlyList<ItemChange> Risers, IReadOnlyList<ItemChange> Fallers);

/// <param name="Price">The latest price in the alert's currency; null when Steam gave none.</param>
/// <param name="Known">Steam was already asked for the price.</param>
/// <param name="ToldAt">When the message went out; it goes out again after the price has been above the target.</param>
public sealed record ItemAlert(Guid Id, InventoryGame Game, string MarketName, string Name, string Url, string? ImageUrl, decimal Target, InventoryCurrency Currency, decimal? Price,
    bool Known, bool Reached, DateTimeOffset? ToldAt);

public sealed record ItemAlerts(IReadOnlyList<ItemAlert> Alerts, int Limit, MoneyIn Money);

/// <param name="Target">The price as typed, in the reader's currency.</param>
public sealed record NewItemAlert(InventoryGame Game, [MaxLength(200)] string MarketName, [MaxLength(30)] string Target);

public sealed record InventorySharing(bool Shares);

public sealed record TradeLinkInput([MaxLength(300)] string Link);

public sealed record CurrencyChoice(InventoryCurrency Currency);

public sealed record InventoryOwner(ulong UserId, decimal Total, decimal Cs2, decimal Dota2, decimal? Week);

public sealed record InventoryBoard(MoneyIn Money, bool Shares, IReadOnlyList<InventoryOwner> People);

/// <param name="Place">Its place in the whole queue, from 1.</param>
/// <param name="Minutes">Minutes until it is its turn, at most.</param>
public sealed record PriceInLine(int Place, int Minutes, string Name, InventoryGame Game, PriceReason Reason, DateTimeOffset? CheckedAt);

/// <summary>What is read from Steam next. Of whom an inventory is, only the reader's own are told.</summary>
/// <param name="Mine">How many of the reader's items wait; the first of them are in <paramref name="First"/>.</param>
public sealed record InventoryLine(int EveryMinutes, int PricesPerRun, int InventoriesPerRun, int Prices, int Inventories, int Priced, int Mine, IReadOnlyList<PriceInLine> First);

/// <summary>What members' CS2 and Dota 2 items are worth on the Steam Community Market.</summary>
[Route("api/v1/servers/{guildId}/inventory")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class InventoryController(ISender sender, IDashboardDiscord discord, ISteamDirectory steam, IInventoryStore store, ICsFloatPrices csFloat, ICsFloatListings listings, ISkinViewer viewer, IJobSchedule schedule,
    IMemoryCache memory) : ApiController
{
    private const int PageSize = 48, BestShown = 6, LineShown = 100, ChangesShown = 50, CopiesShown = 50;
    private static readonly TimeSpan UndoFor = TimeSpan.FromMinutes(5);

    private static string Language => CultureInfo.CurrentUICulture.TwoLetterISOLanguageName is var language && language is "uk" or "ru" ? language : "en";

    /// <param name="member">Someone else, if they share theirs; the reader by default.</param>
    [HttpGet(Name = "getInventory")]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<InventorySummary>> Get(ulong guildId, ulong? member, CancellationToken cancellationToken)
    {
        if (!await IsHereAsync(guildId, member, cancellationToken))
            return NotFound();
        var found = await sender.Send(new GetInventoryQuery(UserId, member ?? UserId, Language), cancellationToken);
        if (found.IsFailure)
            return Refused(found.Error);
        var view = found.Value;
        var money = new Converter(view.Currency, view.Rates);
        var alerts = Alerts(view);
        // Someone else's account that isn't proven stays between them and HappyMix.
        var accounts = view.Accounts.Where(account => view.IsOwner || account.Counted).ToArray();
        var personas = accounts.Length == 0 ? new Dictionary<string, SteamPersona>()
            : await steam.GetPersonasAsync(accounts.Select(account => account.Account.SteamId).ToArray(), cancellationToken);
        int Count(InventoryGame game) => view.Value.Items.Where(item => item.Game == game).Sum(item => item.Count);
        return new InventorySummary(view.MemberId, view.IsOwner, view.Shared, money.Info, money.Of(view.Value.Total), money.Of(view.Value.Cs2), money.Of(view.Value.Dota2),
            Count(InventoryGame.Cs2), Count(InventoryGame.Dota2), view.Value.Unpriced,
            new ValueChanges(money.Of(view.Change(1)), money.Of(view.Change(7)), money.Of(view.Change(30))),
            view.History.Select(day => new ValueDay(day.Day, money.Of(day.Total), money.Of(day.Cs2), money.Of(day.Dota2))).ToArray(),
            InventoryValuation.Sort(view.Value.Items.Where(item => item.Unit is not null), "value").Take(BestShown).Select(item => Item(item, view.Catalog, money, alerts)).ToArray(),
            accounts.Select(account => new InventorySteamAccount(account.Account.SteamId,
                account.Account.Label ?? personas.GetValueOrDefault(account.Account.SteamId)?.Name ?? account.Account.SteamId,
                account.Account.IsMain, account.Counted, InventoryValuation.Games.Select(game => account.Scan(game) is { } scan
                    ? new AccountCheck(game, scan.Status, scan.ItemCount, scan.CheckedAt) : new AccountCheck(game, null, 0, null)).ToArray(),
                TradeLinks.Of(account.Account))).ToArray(),
            view.Watches.Count, listings.Enabled);
    }

    [HttpGet("items", Name = "getInventoryItems")]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ItemPage>> Items(ulong guildId, ulong? member, [FromQuery] ItemFilter filter, CancellationToken cancellationToken)
    {
        if (!await IsHereAsync(guildId, member, cancellationToken))
            return NotFound();
        var found = await sender.Send(new GetInventoryQuery(UserId, member ?? UserId, Language), cancellationToken);
        if (found.IsFailure)
            return Refused(found.Error);
        var view = found.Value;
        var watches = view.IsOwner ? Alerts(view) : Alerts(await store.WatchesAsync(UserId, cancellationToken));
        var list = filter is { Prices: PriceSource.CsFloat, Game: InventoryGame.Cs2 } ? await csFloat.GetAsync(cancellationToken) : null;
        var pieces = filter.Game == InventoryGame.Dota2 ? [] : await store.PiecesAsync(
            view.Accounts.Where(account => account.Counted).Select(account => account.Account.SteamId).ToArray(), cancellationToken);
        var items = list is null ? InventoryValuation.WithCopies(view.Value.Items, pieces)
            : InventoryValuation.At(list, view.Value.Items, pieces, listings.Enabled ? await store.FloatPricesAsync(cancellationToken) : []);
        return Page(items, view.Catalog, filter, new Converter(view.Currency, view.Rates), watches, list);
    }

    /// <summary>Which items became more or less expensive, and by how much.</summary>
    [HttpGet("changes", Name = "getItemChanges")]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ItemChanges>> Changes(ulong guildId, ulong? member, InventoryGame? game, ChangeOrder sort, [Range(1, PriceHistory.MaxPeriod)] int days = 7,
        CancellationToken cancellationToken = default)
    {
        if (!await IsHereAsync(guildId, member, cancellationToken))
            return NotFound();
        var found = await sender.Send(new GetPriceMovesQuery(UserId, member ?? UserId, days, Language), cancellationToken);
        if (found.IsFailure)
            return Refused(found.Error);
        var (view, all, waiting, since) = found.Value;
        var moves = all.Where(move => game is null || move.Item.Game == game).ToArray();
        var money = new Converter(view.Currency, view.Rates);
        var alerts = view.IsOwner ? Alerts(view) : Alerts(await store.WatchesAsync(UserId, cancellationToken));
        var up = moves.Where(move => move.Each > 0).ToArray();
        var down = moves.Where(move => move.Each < 0).ToArray();
        ItemChange[] Biggest(PriceMove[] list) => list.OrderByDescending(move => Math.Abs(sort == ChangeOrder.Percent ? move.Percent : move.Total))
            .ThenByDescending(move => Math.Abs(move.Total)).ThenBy(move => move.Item.Name, StringComparer.CurrentCulture).Take(ChangesShown)
            .Select(move => new ItemChange(Item(move.Item, view.Catalog, money, alerts), money.Of(move.Before), money.Of(move.Now), money.Of(move.Total),
                Math.Round(move.Percent, 1), move.Since)).ToArray();
        return new ItemChanges(money.Info, money.Of(up.Sum(move => move.Total)), money.Of(down.Sum(move => move.Total)), up.Length, down.Length,
            moves.Length - up.Length - down.Length, waiting, since, Biggest(up), Biggest(down));
    }

    /// <summary>Every kind of item HappyMix has seen, to set a price alert for. It doesn't tell who has them.</summary>
    [HttpGet("market", Name = "getMarketItems")]
    public async Task<ActionResult<ItemPage>> Market(ulong guildId, [FromQuery] ItemFilter filter, CancellationToken cancellationToken)
    {
        var known = (await sender.Send(new GetItemPickerQuery(Language), cancellationToken)).Value;
        return Page(known.Items.Where(item => item.Marketable), known.Catalog, filter, await MoneyAsync(cancellationToken),
            Alerts(await store.WatchesAsync(UserId, cancellationToken)));
    }

    [HttpGet("alerts", Name = "getItemAlerts")]
    public async Task<ActionResult<ItemAlerts>> GetAlerts(ulong guildId, CancellationToken cancellationToken)
    {
        var view = (await sender.Send(new GetInventoryQuery(UserId, UserId, Language), cancellationToken)).Value;
        return new ItemAlerts(view.Watches.Select(item =>
        {
            var watch = item.Watch;
            decimal? price = item.Price?.Price is { } usd ? InventoryValuation.Convert(usd, watch.Currency, view.Rates) : null;
            return new ItemAlert(watch.Id, watch.Game, watch.MarketHashName, view.Catalog.NameOf(watch.Game, watch.MarketHashName, watch.MarketHashName),
                InventoryValuation.MarketUrl(watch.Game, watch.MarketHashName), InventoryValuation.IconUrl(item.Icon, 192), watch.Target, watch.Currency, price, item.Price is not null,
                price <= watch.Target, watch.NotifiedAt);
        }).ToArray(), InventoryValuation.MaxWatches, new Converter(view.Currency, view.Rates).Info);
    }

    /// <summary>Sets a price alert, or changes the target of the one the item has.</summary>
    [HttpPut("alerts", Name = "saveItemAlert")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveAlert(ulong guildId, NewItemAlert input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new AddPriceWatchCommand(UserId, guildId, input.Game, input.MarketName, input.Target), cancellationToken));

    [HttpDelete("alerts/{id:guid}", Name = "removeItemAlert")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveAlert(ulong guildId, Guid id, CancellationToken cancellationToken)
    {
        if ((await store.WatchesAsync(UserId, cancellationToken)).FirstOrDefault(watch => watch.Id == id) is { } watch)
            memory.Set(Removed(id), watch, UndoFor);
        return Done(await sender.Send(new RemovePriceWatchCommand(UserId, id), cancellationToken));
    }

    /// <summary>Undoes a removal of the last minutes.</summary>
    [HttpPost("alerts/{id:guid}/restore", Name = "restoreItemAlert")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RestoreAlert(ulong guildId, Guid id, CancellationToken cancellationToken)
    {
        var watches = await store.WatchesAsync(UserId, cancellationToken);
        if (!memory.TryGetValue(Removed(id), out PriceWatch? watch) || watch is null || watches.Count >= InventoryValuation.MaxWatches
            || watches.Any(other => (other.Game, other.MarketHashName) == (watch.Game, watch.MarketHashName)))
            return Refused(new ErrorDescriptor("Inventory.TooLate", "Inventory_TooLate"));
        await store.SaveWatchAsync(watch, cancellationToken);
        memory.Remove(Removed(id));
        return NoContent();
    }

    [HttpPut("sharing", Name = "shareInventory")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Share(ulong guildId, InventorySharing input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetInventorySharingCommand(UserId, input.Shares), cancellationToken));

    /// <summary>Keeps a trade link of the reader's own Steam account; who may see their inventory may then open it.</summary>
    [HttpPut("trade-link", Name = "saveTradeLink")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveTradeLink(ulong guildId, TradeLinkInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SaveTradeLinkCommand(UserId, input.Link), cancellationToken));

    [HttpDelete("trade-link/{steamId}", Name = "removeTradeLink")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveTradeLink(ulong guildId, string steamId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveTradeLinkCommand(UserId, steamId), cancellationToken));

    [HttpPut("currency", Name = "saveCurrency")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Currency(ulong guildId, CurrencyChoice input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetInventoryCurrencyCommand(UserId, input.Currency), cancellationToken));

    /// <summary>Members who share their value, most valuable first.</summary>
    [HttpGet("board", Name = "getInventoryBoard")]
    public async Task<ActionResult<InventoryBoard>> Board(ulong guildId, CancellationToken cancellationToken)
    {
        var people = (await discord.PeopleAsync(guildId, cancellationToken)).Values.Where(person => person is { InServer: true, IsBot: false }).Select(person => person.Id).ToArray();
        var board = (await sender.Send(new GetInventoryBoardQuery(people), cancellationToken)).Value;
        var money = await MoneyAsync(cancellationToken);
        return new InventoryBoard(money.Info, (await store.SharedAsync(cancellationToken)).Contains(UserId),
            board.Select(entry => new InventoryOwner(entry.UserId, money.Of(entry.Total), money.Of(entry.Cs2), money.Of(entry.Dota2), money.Of(entry.Change7))).ToArray());
    }

    /// <param name="mine">Only the reader's own items.</param>
    [HttpGet("queue", Name = "getInventoryQueue")]
    public async Task<ActionResult<InventoryLine>> Queue(ulong guildId, bool mine, CancellationToken cancellationToken)
    {
        var plan = (await sender.Send(new GetRefreshPlanQuery(UserId, Language), cancellationToken)).Value;
        int every = (await schedule.ListAsync(cancellationToken)).FirstOrDefault(job => job.Name == "steam-inventory")?.Every ?? 10;
        bool Mine(QueuedPrice item) => plan.Mine.Contains((item.Game, item.MarketHashName));
        return new InventoryLine(every, plan.PricesPerRun, plan.ScansPerRun, plan.Prices.Count, plan.Scans.Count, plan.Priced, plan.Prices.Count(Mine),
            plan.Prices.Select((item, index) => (Item: item, Place: index + 1)).Where(row => !mine || Mine(row.Item)).Take(LineShown)
                .Select(row => new PriceInLine(row.Place, ((row.Place - 1) / plan.PricesPerRun + 1) * every,
                    plan.Catalog.NameOf(row.Item.Game, row.Item.MarketHashName, row.Item.MarketHashName), row.Item.Game, row.Item.Reason, row.Item.CheckedAt)).ToArray());
    }

    private IActionResult Done(Result result) => result.IsFailure ? Refused(result.Error) : NoContent();

    private (string, ulong, Guid) Removed(Guid id) => ("removed-price-alert", UserId, id);

    private async Task<bool> IsHereAsync(ulong guildId, ulong? member, CancellationToken cancellationToken) => member is not { } id || id == UserId
        || (await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(id) is { InServer: true, IsBot: false };

    private async Task<Converter> MoneyAsync(CancellationToken cancellationToken) =>
        new(await store.CurrencyAsync(UserId, cancellationToken), await store.RatesAsync(cancellationToken));

    private static HashSet<(InventoryGame, string)> Alerts(InventoryView view) => Alerts(view.Watches.Select(item => item.Watch));

    private static HashSet<(InventoryGame, string)> Alerts(IEnumerable<PriceWatch> watches) =>
        [.. watches.Select(watch => (watch.Game, watch.MarketHashName))];

    private ItemPage Page(IEnumerable<ValuedItem> items, ItemCatalog catalog, ItemFilter filter, Converter money, HashSet<(InventoryGame, string)> alerts,
        CsFloatPriceList? csFloat = null)
    {
        var picked = ItemSearch.Parse(filter.Game is null ? null : filter.Tags, filter.Game ?? InventoryGame.Cs2);
        var narrowed = InventoryValuation.Filter(items, filter.Game, filter.Search, filter.Show.ToString().ToLowerInvariant(), filter.Min is > 0 and var min ? min * money.UsdPerOne : null,
            filter.Show == ItemState.Sellable).ToArray();
        var matching = InventoryValuation.Sort(ItemSearch.WithTags(narrowed, picked), filter.Sort.ToString().ToLowerInvariant()).ToArray();
        int skipped = (filter.Page - 1) * PageSize;
        return new ItemPage(money.Info, matching.Skip(skipped).Take(PageSize).Select(item => Item(item, catalog, money, alerts))
                .Select(item => csFloat is null ? item : item with { Url = InventoryValuation.CsFloatUrl(item.MarketName) }).ToArray(), matching.Length,
            matching.Sum(item => item.Count), money.Of(matching.Sum(item => item.Total)), matching.Length > skipped + PageSize,
            filter.Game is not { } game ? [] : ItemSearch.Facets(narrowed, game, picked, catalog).Select(facet => new ItemFacet(facet.Category, facet.Label,
                facet.Values.Select(value => FacetValue(facet.Category, value, narrowed.Where(item => ItemSearch.Matches(item.Tags, picked, facet.Category)
                    && item.Tags.Any(tag => tag.Category == facet.Category && tag.Value == value.Value)).ToArray(), money)).ToArray())).ToArray(),
            csFloat is null ? PriceSource.Steam : PriceSource.CsFloat, csFloat?.ReadAt);
    }

    private static ItemFacetValue FacetValue(string category, FacetValue value, ValuedItem[] items, Converter money)
    {
        const string Hero = "npc_dota_hero_";
        string? image = category == "Hero" && value.Value.StartsWith(Hero, StringComparison.Ordinal)
            ? $"https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/{Uri.EscapeDataString(value.Value[Hero.Length..])}.png"
            : InventoryValuation.IconUrl(items.Where(item => item.IconUrl is not null).MaxBy(item => item.Unit ?? 0)?.IconUrl, 192);
        return new ItemFacetValue(value.Value, value.Label, value.Count, value.Color, money.Of(items.Sum(item => item.Total)), image);
    }

    private SteamItem Item(ValuedItem item, ItemCatalog catalog, Converter money, HashSet<(InventoryGame, string)> alerts) =>
        new(item.Game, item.MarketHashName, item.Name, InventoryValuation.MarketUrl(item.Game, item.MarketHashName), InventoryValuation.IconUrl(item.IconUrl, 192), item.Count,
            item.Marketable, money.Of(item.Unit), money.Of(item.Total), ItemSearch.RarityColor(item.Game, item.Tags, catalog),
            ItemSearch.CardTags(item.Game, item.Tags).Select(tag => new SteamItemTag(tag.Category, tag.Value, catalog.TagLabel(item.Game, tag.Category, tag.Value))).ToArray(),
            alerts.Contains((item.Game, item.MarketHashName)))
        {
            Exact = item.Pricing is { } pricing ? Exact(pricing, money)
                : item is { Count: 1, Copies: [var only] } ? Exact(Unpriced(only), money) : null,
            Copies = item.Count > 1 ? item.Copies.Take(CopiesShown).Select(piece => Exact(Unpriced(piece), money)).ToArray() : []
        };

    private static ItemPricing Unpriced(ItemPiece piece) => new(piece, null, null, piece.Extras.Select(extra => new PricedExtra(extra, null)).ToArray());

    private ExactItem Exact(ItemPricing pricing, Converter money) =>
        new(pricing.Piece.AssetId, pricing.Piece.Wear, pricing.Piece.Pattern, money.Of(pricing.Lowest),
            pricing.ByFloat is { } asGood ? new AsGoodListing(money.Of(asGood.Price), asGood.ListingId is { } id ? InventoryValuation.ListingUrl(id) : null, asGood.CheckedAt) : null,
            pricing.Piece.Certificate is { } certificate ? InventoryValuation.InspectUrl(certificate) : null,
            pricing.Piece is { Certificate: { } seen, Wear: not null } ? viewer.Url(seen) : null,
            pricing.Extras.Select(extra => new AttachedItem(extra.Extra.Kind, extra.Extra.MarketName[(extra.Extra.MarketName.IndexOf('|', StringComparison.Ordinal) + 2)..],
                extra.Extra.ImageUrl, money.Of(extra.Price), (int)Math.Round(extra.Extra.Scraped * 100))).ToArray());

    /// <summary>US dollars in the reader's currency.</summary>
    private sealed class Converter(InventoryCurrency chosen, ExchangeRates? rates)
    {
        private readonly InventoryCurrency shown = rates is null ? InventoryCurrency.Usd : chosen;

        public MoneyIn Info => new(chosen, shown, shown == InventoryCurrency.Usd ? null : rates?.CheckedAt);

        public decimal UsdPerOne => shown == InventoryCurrency.Usd || rates is null || rates.PerUsd(shown) <= 0 ? 1 : 1 / rates.PerUsd(shown);

        public decimal Of(decimal usd) => InventoryValuation.Convert(usd, shown, rates) ?? usd;

        public decimal? Of(decimal? usd) => usd is { } known ? Of(known) : null;
    }
}
