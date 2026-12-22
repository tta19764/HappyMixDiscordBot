using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Inventory;

/// <summary>One linked Steam account on the inventory page: whether it counts (it must be proven) and how its reads went.</summary>
public sealed record InventoryAccount(SteamAccount Account, IReadOnlyList<InventoryScan> Scans)
{
    public bool Counted => Account.Verified;
    public InventoryScan? Scan(InventoryGame game) => Scans.FirstOrDefault(scan => scan.Game == game);
}

/// <summary>A price alert with the item's latest known price (US dollars) and picture.</summary>
public sealed record PriceWatchView(PriceWatch Watch, MarketPrice? Price, string? Icon);

/// <summary>
/// A member's inventory page as one viewer may see it, in the viewer's <see cref="Currency"/> (values are kept in US
/// dollars and converted with <see cref="Rates"/>). Alerts are shown only to the member.
/// </summary>
public sealed record InventoryView(ulong MemberId, bool IsOwner, bool Shared, IReadOnlyList<InventoryAccount> Accounts, InventoryValue Value,
    IReadOnlyList<InventorySnapshot> History, IReadOnlyList<PriceWatchView> Watches, InventoryCurrency Currency, ExchangeRates? Rates)
{
    /// <summary>Item and tag names in the page language; the items in <see cref="Value"/> already carry their names and tags.</summary>
    public ItemCatalog Catalog { get; init; } = ItemCatalog.Empty;

    public decimal? Change(int days) => InventoryValuation.Change(History, days);
    public DateTimeOffset? CheckedAt => Accounts.SelectMany(account => account.Scans).Select(scan => (DateTimeOffset?)scan.CheckedAt).Max();
}

/// <summary>A member on the server's inventory board.</summary>
public sealed record InventoryBoardEntry(ulong UserId, decimal Cs2, decimal Dota2, decimal? Change7)
{
    public decimal Total => Cs2 + Dota2;
}

/// <summary>
/// The inventory page of <paramref name="MemberId"/>: the member always sees it, others only when the member shares it.
/// Names are in <paramref name="Language"/> ("en", "uk" or "ru") where Steam gave them.
/// </summary>
public sealed record GetInventoryQuery(ulong ViewerId, ulong MemberId, string Language = "en") : IQuery<InventoryView>;

/// <summary>
/// Every kind of item seen in a linked inventory, with prices (US dollars), pictures, tags and names in the page
/// language: what price alerts are picked from. Item names only, never who holds them.
/// </summary>
public sealed record ItemPicker(IReadOnlyList<ValuedItem> Items, ItemCatalog Catalog);

public sealed record GetItemPickerQuery(string Language = "en") : IQuery<ItemPicker>;

/// <summary>Members among <paramref name="MemberIds"/> who share their value, most valuable first.</summary>
public sealed record GetInventoryBoardQuery(IReadOnlyCollection<ulong> MemberIds) : IQuery<IReadOnlyList<InventoryBoardEntry>>;

public sealed record SetInventorySharingCommand(ulong UserId, bool Shared) : ICommand;

public sealed record SetInventoryCurrencyCommand(ulong UserId, InventoryCurrency Currency) : ICommand;

/// <summary>
/// A price alert for an item (its Steam Market name) at a typed target price in the member's currency. Setting one again
/// for the same item changes its target.
/// </summary>
public sealed record AddPriceWatchCommand(ulong UserId, ulong GuildId, InventoryGame Game, string MarketHashName, string Target) : ICommand;

public sealed record RemovePriceWatchCommand(ulong UserId, Guid Id) : ICommand;

/// <summary>An alert to send: the item sells for <see cref="Price"/> (in the alert's currency), at or under the member's target.</summary>
public sealed record PriceAlert(PriceWatch Watch, decimal Price, string? Icon);

/// <summary>
/// The slow refresh, run by a job every few minutes: reads a few due inventories, asks for a few due prices, saves each
/// member's value for today and returns the price alerts to send (already marked as sent).
/// </summary>
public sealed record RefreshInventoriesCommand : ICommand<IReadOnlyList<PriceAlert>>;

/// <summary>An inventory waiting for a read: whose Steam account, which game, and when it was last read (and how).</summary>
public sealed record QueuedScan(string SteamId, ulong UserId, InventoryGame Game, DateTimeOffset? CheckedAt, InventoryStatus? Status);

/// <summary>
/// What the Steam refresh will do next, in its order: inventories to read and prices to ask, with how many of each it
/// does per run; <see cref="Mine"/> marks the viewer's items.
/// </summary>
public sealed record RefreshPlan(IReadOnlyList<QueuedScan> Scans, IReadOnlyList<QueuedPrice> Prices, int ScansPerRun, int PricesPerRun,
    IReadOnlySet<(InventoryGame Game, string MarketHashName)> Mine, ItemCatalog Catalog, int Priced);

/// <summary>The refresh queue; <paramref name="ViewerId"/>'s own items are marked.</summary>
public sealed record GetRefreshPlanQuery(ulong ViewerId, string Language = "en") : IQuery<RefreshPlan>;

internal sealed class InventoryHandlers(IInventoryStore store, IPlayerGameStore players, ISteamMarket market, IExchangeRateSource exchange, IClock clock) :
    IQueryHandler<GetInventoryQuery, InventoryView>, IQueryHandler<GetInventoryBoardQuery, IReadOnlyList<InventoryBoardEntry>>, IQueryHandler<GetItemPickerQuery, ItemPicker>,
    ICommandHandler<SetInventorySharingCommand>, ICommandHandler<SetInventoryCurrencyCommand>, ICommandHandler<AddPriceWatchCommand>, ICommandHandler<RemovePriceWatchCommand>,
    ICommandHandler<RefreshInventoriesCommand, IReadOnlyList<PriceAlert>>, IQueryHandler<GetRefreshPlanQuery, RefreshPlan>,
    IQueryHandler<GetPriceMovesQuery, PriceMoves>
{
    private static readonly ErrorDescriptor Hidden = new("Inventory.Hidden", "Inv_Hidden");
    private static readonly ErrorDescriptor BadName = new("Inventory.Name", "Inv_WatchBadName");
    private static readonly ErrorDescriptor BadTarget = new("Inventory.Target", "Inv_WatchBadTarget");
    private static readonly ErrorDescriptor TooMany = new("Inventory.TooMany", "Inv_WatchTooMany");

    public async Task<Result<InventoryView>> Handle(GetInventoryQuery query, CancellationToken cancellationToken)
    {
        bool owner = query.ViewerId == query.MemberId;
        bool shared = (await store.SharedAsync(cancellationToken)).Contains(query.MemberId);
        if (!owner && !shared)
            return Result.Failure<InventoryView>(Hidden);
        var accounts = await players.ListSteamAsync(query.MemberId);
        var ids = accounts.Select(account => account.SteamId).ToArray();
        var scans = await store.ScansAsync(ids, cancellationToken);
        var counted = accounts.Where(account => account.Verified).Select(account => account.SteamId).ToHashSet(StringComparer.Ordinal);
        var items = (await store.ItemsAsync(ids, cancellationToken)).Where(item => counted.Contains(item.SteamId)).ToArray();
        var prices = await store.PricesAsync(cancellationToken);
        var today = DateOnly.FromDateTime(clock.UtcNow.UtcDateTime);
        var history = await store.SnapshotsAsync([query.MemberId], today.AddDays(-InventoryValuation.HistoryDays), cancellationToken);
        var watches = owner ? await store.WatchesAsync(query.MemberId, cancellationToken) : [];
        var priceOf = prices.ToDictionary(price => (price.Game, price.MarketHashName));
        var iconOf = owner ? await IconsAsync(items, cancellationToken) : new Dictionary<(InventoryGame, string), string>();
        var catalog = await store.CatalogAsync(query.Language, cancellationToken);
        var value = InventoryValuation.Value(items, prices);
        return Result.Success(new InventoryView(query.MemberId, owner, shared,
            accounts.Select(account => new InventoryAccount(account, scans.Where(scan => scan.SteamId == account.SteamId).ToArray())).ToArray(),
            value with { Items = value.Items.Select(item => item.In(catalog)).ToArray() }, history,
            watches.OrderBy(watch => watch.MarketHashName, StringComparer.CurrentCultureIgnoreCase)
                .Select(watch => new PriceWatchView(watch, priceOf.GetValueOrDefault((watch.Game, watch.MarketHashName)),
                    iconOf.GetValueOrDefault((watch.Game, watch.MarketHashName)))).ToArray(),
            await store.CurrencyAsync(query.ViewerId, cancellationToken), await store.RatesAsync(cancellationToken)) { Catalog = catalog });
    }

    public async Task<Result<PriceMoves>> Handle(GetPriceMovesQuery query, CancellationToken cancellationToken)
    {
        var found = await Handle(new GetInventoryQuery(query.ViewerId, query.MemberId, query.Language), cancellationToken);
        if (found.IsFailure)
            return Result.Failure<PriceMoves>(found.Error);
        var today = DateOnly.FromDateTime(clock.UtcNow.UtcDateTime);
        var items = found.Value.Value.Items.Where(item => item.Unit is not null).ToArray();
        var days = (await store.PriceDaysAsync(items.Select(item => item.MarketHashName).Distinct().ToArray(), today.AddDays(-PriceHistory.KeepDays), cancellationToken))
            .ToLookup(day => (day.Game, day.MarketHashName));
        var moves = items.Select(item => PriceHistory.Move(item, days[(item.Game, item.MarketHashName)], query.Days)).OfType<PriceMove>().ToArray();
        DateOnly? first = days.Count == 0 ? null : days.Min(item => item.First().Day);
        return Result.Success(new PriceMoves(found.Value, moves, items.Length - moves.Length, first > today.AddDays(-query.Days) ? first : null));
    }

    public async Task<Result<ItemPicker>> Handle(GetItemPickerQuery query, CancellationToken cancellationToken)
    {
        var catalog = await store.CatalogAsync(query.Language, cancellationToken);
        var prices = (await store.PricesAsync(cancellationToken)).ToDictionary(price => (price.Game, price.MarketHashName), price => price.Price);
        var icons = await store.IconsAsync(cancellationToken);
        var items = (await store.KnownItemsAsync(cancellationToken))
            .Select(item => new ValuedItem(item.Game, item.MarketHashName, item.Name, item.IconUrl ?? icons.GetValueOrDefault((item.Game, item.MarketHashName)), 1,
                item.Marketable, item.Marketable ? prices.GetValueOrDefault((item.Game, item.MarketHashName)) : null).In(catalog))
            .ToArray();
        return Result.Success(new ItemPicker(items, catalog));
    }

    /// <summary>Known item pictures: from inventories first, then from market lookups (an empty one means none).</summary>
    private async Task<Dictionary<(InventoryGame, string), string>> IconsAsync(IEnumerable<InventoryItem> items, CancellationToken cancellationToken)
    {
        var icons = new Dictionary<(InventoryGame, string), string>();
        foreach (var ((game, name), icon) in await store.IconsAsync(cancellationToken))
            if (icon.Length > 0)
                icons[(game, name)] = icon;
        foreach (var item in items)
            if (item.IconUrl is { Length: > 0 } icon)
                icons[(item.Game, item.MarketHashName)] = icon;
        return icons;
    }

    public async Task<Result<IReadOnlyList<InventoryBoardEntry>>> Handle(GetInventoryBoardQuery query, CancellationToken cancellationToken)
    {
        var shared = await store.SharedAsync(cancellationToken);
        var members = query.MemberIds.Where(shared.Contains).Distinct().ToArray();
        var today = DateOnly.FromDateTime(clock.UtcNow.UtcDateTime);
        var snapshots = await store.SnapshotsAsync(members, today.AddDays(-30), cancellationToken);
        IReadOnlyList<InventoryBoardEntry> board = snapshots.GroupBy(snapshot => snapshot.UserId).Select(group =>
            {
                var history = group.OrderBy(snapshot => snapshot.Day).ToArray();
                return new InventoryBoardEntry(group.Key, history[^1].Cs2, history[^1].Dota2, InventoryValuation.Change(history, 7));
            })
            .OrderByDescending(entry => entry.Total).ToArray();
        return Result.Success(board);
    }

    public async Task<Result> Handle(SetInventorySharingCommand command, CancellationToken cancellationToken)
    {
        await store.SetSharedAsync(command.UserId, command.Shared, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(SetInventoryCurrencyCommand command, CancellationToken cancellationToken)
    {
        if (!Enum.IsDefined(command.Currency))
            return Result.Failure(BadTarget);
        await store.SetCurrencyAsync(command.UserId, command.Currency, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(AddPriceWatchCommand command, CancellationToken cancellationToken)
    {
        string name = command.MarketHashName.Trim();
        if (name.Length is 0 or > 200 || !Enum.IsDefined(command.Game))
            return Result.Failure(BadName);
        var currency = await store.CurrencyAsync(command.UserId, cancellationToken);
        // The highest target is the same amount of money in every currency.
        decimal max = InventoryValuation.MaxTarget * (currency == InventoryCurrency.Usd ? 1 : (await store.RatesAsync(cancellationToken))?.PerUsd(currency) ?? 100);
        if (InventoryValuation.ParsePrice(command.Target) is not { } target || target <= 0 || target > max)
            return Result.Failure(BadTarget);
        var watches = await store.WatchesAsync(command.UserId, cancellationToken);
        var same = watches.FirstOrDefault(watch => watch.Game == command.Game && string.Equals(watch.MarketHashName, name, StringComparison.Ordinal));
        if (same is null && watches.Count >= InventoryValuation.MaxWatches)
            return Result.Failure(TooMany);
        await store.SaveWatchAsync(same is null
            ? new PriceWatch(Guid.NewGuid(), command.UserId, command.GuildId, command.Game, name, target, clock.UtcNow, null) { Currency = currency }
            : same with { Target = target, GuildId = command.GuildId, NotifiedAt = null, Currency = currency }, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(RemovePriceWatchCommand command, CancellationToken cancellationToken)
    {
        await store.RemoveWatchAsync(command.UserId, command.Id, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<RefreshPlan>> Handle(GetRefreshPlanQuery query, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var accounts = await players.ListVerifiedSteamAsync();
        var ids = accounts.Select(account => account.SteamId).Distinct(StringComparer.Ordinal).ToArray();
        var owner = accounts.GroupBy(account => account.SteamId, StringComparer.Ordinal).ToDictionary(group => group.Key, group => group.First().UserId, StringComparer.Ordinal);
        var scanned = (await store.ScansAsync(ids, cancellationToken)).ToDictionary(scan => (scan.SteamId, scan.Game));
        var scans = ids.SelectMany(id => InventoryValuation.Games.Select(game => (Id: id, Game: game, Scan: scanned.GetValueOrDefault((id, game)))))
            .Where(item => InventoryValuation.ScanDue(item.Scan, now))
            .OrderBy(item => item.Scan?.CheckedAt ?? DateTimeOffset.MinValue)
            .Select(item => new QueuedScan(item.Id, owner[item.Id], item.Game, item.Scan?.CheckedAt, item.Scan?.Status)).ToArray();
        var items = await store.ItemsAsync(ids, cancellationToken);
        var prices = await store.PricesAsync(cancellationToken);
        var mineIds = accounts.Where(account => account.UserId == query.ViewerId).Select(account => account.SteamId).ToHashSet(StringComparer.Ordinal);
        var mine = items.Where(item => mineIds.Contains(item.SteamId)).Select(item => (item.Game, item.MarketHashName))
            .Concat((await store.WatchesAsync(query.ViewerId, cancellationToken)).Select(watch => (watch.Game, watch.MarketHashName))).ToHashSet();
        var queue = InventoryValuation.PriceQueue(items, await store.WatchesAsync(null, cancellationToken), prices, now);
        return Result.Success(new RefreshPlan(scans, queue, InventoryValuation.ScansPerRun, InventoryValuation.PricesPerRun, mine,
            await store.CatalogAsync(query.Language, cancellationToken), prices.Count(price => price.Price is not null)));
    }

    public async Task<Result<IReadOnlyList<PriceAlert>>> Handle(RefreshInventoriesCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var rates = await store.RatesAsync(cancellationToken);
        if (rates is null || now - rates.CheckedAt >= InventoryValuation.RatesAge)
            if (await exchange.GetAsync(cancellationToken) is { } fresh)
            {
                rates = fresh with { CheckedAt = now };
                await store.SaveRatesAsync(rates, cancellationToken);
            }
        var accounts = await players.ListVerifiedSteamAsync();
        var ids = accounts.Select(account => account.SteamId).Distinct(StringComparer.Ordinal).ToArray();
        await store.ForgetAccountsAsync(ids, cancellationToken);

        // Inventories: never read first, then the oldest reads.
        bool limited = false;
        var scans = (await store.ScansAsync(ids, cancellationToken)).ToDictionary(scan => (scan.SteamId, scan.Game));
        var dueScans = ids.SelectMany(id => InventoryValuation.Games.Select(game => (Id: id, Game: game, Scan: scans.GetValueOrDefault((id, game)))))
            .Where(item => InventoryValuation.ScanDue(item.Scan, now))
            .OrderBy(item => item.Scan?.CheckedAt ?? DateTimeOffset.MinValue).Take(InventoryValuation.ScansPerRun).ToArray();
        foreach (var (id, game, _) in dueScans)
        {
            var read = await market.GetInventoryAsync(id, game, "en", cancellationToken);
            if (read.RateLimited)
            {
                limited = true;
                break;
            }
            await store.SaveScanAsync(new InventoryScan(id, game, read.Status, now, read.Items.Sum(item => item.Count)),
                read.Status == InventoryStatus.Failed ? null : read.Items, cancellationToken);
            if (read.Status == InventoryStatus.Ok)
                await store.SaveCatalogAsync(game, "en", read.Items, read.TagNames, cancellationToken);
        }

        // Item and tag names in Ukrainian and Russian, with the reads left over: only accounts holding items with no name
        // in that language yet, each at most every 12 hours.
        int spare = limited ? 0 : InventoryValuation.ScansPerRun - dueScans.Length;
        if (spare > 0)
        {
            var languageScans = await store.LanguageScansAsync(cancellationToken);
            var verified = ids.ToHashSet(StringComparer.Ordinal);
            foreach (string language in InventoryValuation.Languages)
            {
                foreach (var (id, game) in (await store.UntranslatedAsync(language, cancellationToken))
                             .Where(account => verified.Contains(account.SteamId)
                                 && (!languageScans.TryGetValue((account.SteamId, account.Game, language), out var at) || now - at >= InventoryValuation.ScanAge))
                             .OrderBy(account => languageScans.TryGetValue((account.SteamId, account.Game, language), out var at) ? at : DateTimeOffset.MinValue)
                             .Take(spare).ToArray())
                {
                    var read = await market.GetInventoryAsync(id, game, language, cancellationToken);
                    if (read.RateLimited)
                    {
                        spare = 0;
                        break;
                    }
                    if (read.Status == InventoryStatus.Ok)
                        await store.SaveCatalogAsync(game, language, read.Items, read.TagNames, cancellationToken);
                    await store.SaveLanguageScanAsync(id, game, language, now, cancellationToken);
                    spare--;
                }
                if (spare <= 0)
                    break;
            }
        }

        // Prices: alerts' items first.
        var items = await store.ItemsAsync(ids, cancellationToken);
        var watches = await store.WatchesAsync(null, cancellationToken);
        var prices = await store.PricesAsync(cancellationToken);
        var known = prices.ToDictionary(price => (price.Game, price.MarketHashName));
        foreach (var (game, name) in InventoryValuation.DuePrices(items, watches, prices, now))
        {
            var lookup = await market.GetPriceAsync(game, name, cancellationToken);
            if (lookup.Status == PriceLookupStatus.RateLimited)
                break;
            // A failed lookup keeps the old price but moves the item to the back of the queue.
            var price = new MarketPrice(game, name, lookup.Status == PriceLookupStatus.Failed ? known.GetValueOrDefault((game, name))?.Price : lookup.Price, now);
            await store.SavePriceAsync(price, cancellationToken);
            known[(game, name)] = price;
        }

        // Pictures of watched items nobody holds, a few at a time.
        var icons = await IconsAsync(items, cancellationToken);
        var stored = await store.IconsAsync(cancellationToken);
        // Someone holds the item: keep its picture for alerts of members who don't.
        foreach (var key in watches.Select(watch => (watch.Game, watch.MarketHashName)).Distinct()
                     .Where(key => icons.ContainsKey(key) && stored.GetValueOrDefault(key) != icons[key]).ToArray())
            await store.SaveIconAsync(key.Game, key.MarketHashName, icons[key], cancellationToken);
        foreach (var (game, name) in watches.Select(watch => (watch.Game, watch.MarketHashName)).Distinct()
                     .Where(key => !icons.ContainsKey(key) && !stored.ContainsKey(key)).Take(InventoryValuation.IconsPerRun).ToArray())
        {
            var lookup = await market.GetIconAsync(game, name, cancellationToken);
            if (lookup.Status == PriceLookupStatus.RateLimited)
                break;
            if (lookup.Status == PriceLookupStatus.Failed)
                continue;
            await store.SaveIconAsync(game, name, lookup.Icon ?? "", cancellationToken);
            if (lookup.Icon is { Length: > 0 } icon)
                icons[(game, name)] = icon;
        }

        // Alerts.
        var alerts = new List<PriceAlert>();
        foreach (var watch in watches)
        {
            decimal? price = known.GetValueOrDefault((watch.Game, watch.MarketHashName))?.Price;
            if (InventoryValuation.ShouldAlert(watch, price, rates))
            {
                var sent = watch with { NotifiedAt = now };
                await store.SaveWatchAsync(sent, cancellationToken);
                alerts.Add(new PriceAlert(sent, InventoryValuation.Convert(price!.Value, watch.Currency, rates)!.Value,
                    icons.GetValueOrDefault((watch.Game, watch.MarketHashName))));
            }
            else if (InventoryValuation.ShouldRearm(watch, price, rates))
                await store.SaveWatchAsync(watch with { NotifiedAt = null }, cancellationToken);
        }

        // Today's value of each member with a successful read.
        var okScans = (await store.ScansAsync(ids, cancellationToken)).Where(scan => scan.Status == InventoryStatus.Ok)
            .Select(scan => scan.SteamId).ToHashSet(StringComparer.Ordinal);
        var allPrices = known.Values.ToArray();
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        foreach (var member in accounts.GroupBy(account => account.UserId))
        {
            var mine = member.Select(account => account.SteamId).ToHashSet(StringComparer.Ordinal);
            if (!mine.Overlaps(okScans))
                continue;
            var value = InventoryValuation.Value(items.Where(item => mine.Contains(item.SteamId)), allPrices);
            await store.SaveSnapshotAsync(new InventorySnapshot(member.Key, today, value.Cs2, value.Dota2), cancellationToken);
        }
        return Result.Success<IReadOnlyList<PriceAlert>>(alerts);
    }
}
