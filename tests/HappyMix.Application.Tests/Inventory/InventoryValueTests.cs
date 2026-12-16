using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Inventory;
using HappyMix.Application.Tests.Persistence;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Inventory;

/// <summary>Steam inventory value: reading prices, totals, what's priced next, price alerts, sharing and the refresh.</summary>
public sealed class InventoryValueTests
{
    private const ulong Ann = 10, Bob = 11, Cid = 12;
    private const string AnnMain = "76561198000000010", AnnTwink = "76561198000000011", BobMain = "76561198000000020";
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("$1,234.56", 1234.56)]
    [InlineData("$0.03", 0.03)]
    [InlineData("0,03€", 0.03)]
    [InlineData("1.234,5 ₴", 1234.5)]
    [InlineData("12", 12)]
    [InlineData(" 12.5 ", 12.5)]
    [InlineData("1,234", 1234)]
    public void PricesAreReadAsSteamWritesThemOrPeopleTypeThem(string text, double expected) =>
        Assert.Equal((decimal)expected, InventoryValuation.ParsePrice(text));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("free")]
    [InlineData("$")]
    public void NonPricesAreNull(string? text) => Assert.Null(InventoryValuation.ParsePrice(text));

    [Fact]
    public void TotalsAddUpAccountsAndSkipItemsThatCantBeSold()
    {
        InventoryItem[] items =
        [
            new(AnnMain, InventoryGame.Cs2, "AK", "AK", null, 2, true),
            new(AnnTwink, InventoryGame.Cs2, "AK", "AK", null, 1, true), // the same item on a twink is added up
            new(AnnMain, InventoryGame.Cs2, "Case", "Case", null, 10, true),
            new(AnnMain, InventoryGame.Cs2, "Medal", "Medal", null, 1, false),
            new(AnnMain, InventoryGame.Dota2, "Blades", "Blades", null, 1, true),
            new(AnnMain, InventoryGame.Dota2, "New", "New", null, 4, true) // no price yet
        ];
        MarketPrice[] prices =
        [
            new(InventoryGame.Cs2, "AK", 14.20m, Now), new(InventoryGame.Cs2, "Case", 0.42m, Now), new(InventoryGame.Cs2, "Medal", 99m, Now),
            new(InventoryGame.Dota2, "Blades", 35m, Now), new(InventoryGame.Dota2, "AK", 1000m, Now) // same name, other game: not used
        ];
        var value = InventoryValuation.Value(items, prices);
        Assert.Equal(3 * 14.20m + 10 * 0.42m, value.Cs2);
        Assert.Equal(35m, value.Dota2);
        Assert.Equal(value.Cs2 + value.Dota2, value.Total);
        Assert.Equal(4, value.Unpriced);
        Assert.Equal("AK", value.Items[0].MarketHashName); // most valuable first
        Assert.Equal(3, value.Items[0].Count);
        Assert.Null(value.Items.Single(item => item.Name == "Medal").Unit);
    }

    [Fact]
    public void ItemListsSortByValuePriceCountNameOrCheapest()
    {
        ValuedItem[] items =
        [
            new(InventoryGame.Cs2, "Case", "Case", null, 10, true, 0.50m), // 5.00 in all
            new(InventoryGame.Cs2, "Knife", "Knife", null, 1, true, 800m),
            new(InventoryGame.Dota2, "Blades", "Blades", null, 2, true, 35m), // 70.00
            new(InventoryGame.Cs2, "New", "New", null, 3, true, null), // no price yet
            new(InventoryGame.Cs2, "Medal", "Medal", null, 1, false, null) // can't be sold
        ];
        string[] Order(string? sort) => InventoryValuation.Sort(items, sort).Select(item => item.Name).ToArray();
        Assert.Equal(["Knife", "Blades", "Case", "New", "Medal"], Order(null));
        Assert.Equal(Order(null), Order("unknown"));
        Assert.Equal(["Knife", "Blades", "Case", "Medal", "New"], Order("price"));
        Assert.Equal(["Case", "New", "Blades", "Knife", "Medal"], Order("count"));
        Assert.Equal(["Blades", "Case", "Knife", "Medal", "New"], Order("name"));
        Assert.Equal(["Medal", "Case", "Blades", "Knife", "New"], Order("cheap"));
    }

    [Fact]
    public void ItemListsFilterByGameNameStatePriceAndSellable()
    {
        ValuedItem[] items =
        [
            new(InventoryGame.Cs2, "Recoil Case", "Recoil Case", null, 10, true, 0.50m),
            new(InventoryGame.Cs2, "★ Karambit | Doppler", "Karambit | Doppler", null, 1, true, 800m),
            new(InventoryGame.Dota2, "Golden Basher Blades", "Golden Basher Blades", null, 2, true, 35m),
            new(InventoryGame.Cs2, "New Case", "New Case", null, 3, true, null),
            new(InventoryGame.Cs2, "Service Medal", "Service Medal", null, 1, false, null)
        ];
        string[] Names(InventoryGame? game = null, string? search = null, string? show = null, decimal? min = null, bool hide = false) =>
            InventoryValuation.Filter(items, game, search, show, min, hide).Select(item => item.Name).Order(StringComparer.Ordinal).ToArray();
        Assert.Equal(5, Names().Length);
        Assert.Equal(["Golden Basher Blades"], Names(InventoryGame.Dota2));
        Assert.Equal(["New Case", "Recoil Case"], Names(search: " case "));
        Assert.Equal(["Karambit | Doppler"], Names(search: "★")); // the market name counts too
        Assert.Equal(["Karambit | Doppler"], Names(search: "kar dop")); // every word, at the start of a word
        Assert.Empty(Names(search: "ase")); // "Case" doesn't start with it
        Assert.Equal(["Golden Basher Blades", "Karambit | Doppler", "Recoil Case"], Names(show: "priced"));
        Assert.Equal(["New Case"], Names(show: "unpriced"));
        Assert.Equal(["Service Medal"], Names(show: "unsellable"));
        Assert.Equal(["Golden Basher Blades", "Karambit | Doppler"], Names(min: 10m)); // no price: never above a minimum
        Assert.Equal(["Golden Basher Blades", "Karambit | Doppler", "New Case", "Recoil Case"], Names(hide: true));
        Assert.Empty(Names(show: "unsellable", hide: true));
        Assert.Equal(["New Case"], Names(InventoryGame.Cs2, "case", "unpriced", hide: true));
    }

    [Fact]
    public void WatchedItemsArePricedFirstThenNeverPricedThenOldest()
    {
        InventoryItem[] items =
        [
            new(AnnMain, InventoryGame.Cs2, "Fresh", "Fresh", null, 1, true),
            new(AnnMain, InventoryGame.Cs2, "Old", "Old", null, 1, true),
            new(AnnMain, InventoryGame.Cs2, "Never", "Never", null, 1, true),
            new(AnnMain, InventoryGame.Cs2, "Medal", "Medal", null, 1, false)
        ];
        MarketPrice[] prices =
        [
            new(InventoryGame.Cs2, "Fresh", 1m, Now.AddHours(-2)), new(InventoryGame.Cs2, "Old", 1m, Now.AddHours(-30)),
            new(InventoryGame.Dota2, "Watched", 5m, Now.AddHours(-2)), new(InventoryGame.Dota2, "WatchedFresh", 5m, Now.AddMinutes(-10))
        ];
        PriceWatch[] watches = [Watch(InventoryGame.Dota2, "Watched", 4m), Watch(InventoryGame.Dota2, "WatchedFresh", 4m)];
        var due = InventoryValuation.DuePrices(items, watches, prices, Now);
        Assert.Equal([(InventoryGame.Dota2, "Watched"), (InventoryGame.Cs2, "Never"), (InventoryGame.Cs2, "Old")], due);
        Assert.Single(InventoryValuation.DuePrices(items, watches, prices, Now, limit: 1));
    }

    [Fact]
    public void AlertsGoOutOncePerDrop()
    {
        var watch = Watch(InventoryGame.Cs2, "AK", 10m);
        Assert.False(InventoryValuation.ShouldAlert(watch, null));
        Assert.False(InventoryValuation.ShouldAlert(watch, 10.01m));
        Assert.True(InventoryValuation.ShouldAlert(watch, 10m));
        var told = watch with { NotifiedAt = Now };
        Assert.False(InventoryValuation.ShouldAlert(told, 9m));
        Assert.False(InventoryValuation.ShouldRearm(told, 10m));
        Assert.True(InventoryValuation.ShouldRearm(told, 11m));
    }

    [Fact]
    public void ChangeComparesWithTheValueDaysBefore()
    {
        var day = DateOnly.FromDateTime(Now.UtcDateTime);
        InventorySnapshot[] history = [new(Ann, day.AddDays(-10), 50, 0), new(Ann, day.AddDays(-7), 80, 10), new(Ann, day.AddDays(-1), 90, 10), new(Ann, day, 100, 20)];
        Assert.Equal(20m, InventoryValuation.Change(history, 1));
        Assert.Equal(30m, InventoryValuation.Change(history, 7));
        Assert.Equal(70m, InventoryValuation.Change(history, 10));
        Assert.Null(InventoryValuation.Change(history, 30));
        Assert.Null(InventoryValuation.Change([], 1));
    }

    [Fact]
    public async Task RefreshReadsInventoriesPricesThemSavesTheDayAndSendsAlerts()
    {
        using var fixture = await Fixture.CreateAsync();
        var players = fixture.Players;
        await players.SaveSteamAsync(new SteamAccount(Ann, AnnMain, true, Now, null));
        await players.SaveSteamAsync(new SteamAccount(Ann, AnnTwink, true, Now, null) { IsMain = false });
        await players.SaveSteamAsync(new SteamAccount(Bob, BobMain, true, Now, null));
        fixture.Market.Inventories[(AnnMain, InventoryGame.Cs2)] = new InventoryRead(InventoryStatus.Ok,
            [new(AnnMain, InventoryGame.Cs2, "AK", "AK", null, 2, true), new(AnnMain, InventoryGame.Cs2, "Medal", "Medal", null, 1, false)]);
        fixture.Market.Inventories[(AnnTwink, InventoryGame.Dota2)] = new InventoryRead(InventoryStatus.Ok, [new(AnnTwink, InventoryGame.Dota2, "Blades", "Blades", null, 1, true)]);
        fixture.Market.Inventories[(BobMain, InventoryGame.Cs2)] = new InventoryRead(InventoryStatus.Private, []);
        fixture.Market.Prices[(InventoryGame.Cs2, "AK")] = 14.20m;
        fixture.Market.Prices[(InventoryGame.Dota2, "Blades")] = 35m;
        fixture.Market.Prices[(InventoryGame.Cs2, "Knife")] = 800m;

        Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Cs2, " Knife ", "$850"))).IsSuccess);
        Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Cs2, "AK", "10"))).IsSuccess);
        Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Cs2, "AK", "0"))).IsFailure);
        Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Cs2, "", "5"))).IsFailure);

        var alerts = (await fixture.Sender.Send(new RefreshInventoriesCommand())).Value;
        Assert.Equal("Knife", Assert.Single(alerts).Watch.MarketHashName);
        Assert.Equal(800m, alerts[0].Price);
        Assert.Empty((await fixture.Sender.Send(new RefreshInventoriesCommand())).Value); // told once
        Assert.Equal(6, fixture.Market.InventoryCalls); // 3 accounts × 2 games, then nothing due
        Assert.Equal(3, fixture.Market.PriceCalls); // the alert's item, then two owned ones; the medal can't be sold

        var mine = (await fixture.Sender.Send(new GetInventoryQuery(Ann, Ann))).Value;
        Assert.Equal(28.40m, mine.Value.Cs2);
        Assert.Equal(35m, mine.Value.Dota2);
        Assert.Equal(63.40m, Assert.Single(mine.History).Total);
        Assert.Equal(2, mine.Watches.Count);
        Assert.Equal(InventoryStatus.Private, (await fixture.Sender.Send(new GetInventoryQuery(Bob, Bob))).Value.Accounts[0].Scan(InventoryGame.Cs2)!.Status);

        // Others see it only once it's shared, and never the alerts.
        Assert.True((await fixture.Sender.Send(new GetInventoryQuery(Bob, Ann))).IsFailure);
        Assert.Empty((await fixture.Sender.Send(new GetInventoryBoardQuery([Ann, Bob, Cid]))).Value);
        await fixture.Sender.Send(new SetInventorySharingCommand(Ann, true));
        var shared = (await fixture.Sender.Send(new GetInventoryQuery(Bob, Ann))).Value;
        Assert.Equal(63.40m, shared.Value.Total);
        Assert.Empty(shared.Watches);
        Assert.Equal(Ann, Assert.Single((await fixture.Sender.Send(new GetInventoryBoardQuery([Ann, Bob, Cid]))).Value).UserId);
        Assert.Empty((await fixture.Sender.Send(new GetInventoryBoardQuery([Bob]))).Value); // Bob keeps theirs private

        // The price goes back up: the alert is armed again, and told again on the next drop.
        fixture.Clock.Now = Now.AddHours(2);
        fixture.Market.Prices[(InventoryGame.Cs2, "Knife")] = 900m;
        Assert.Empty((await fixture.Sender.Send(new RefreshInventoriesCommand())).Value);
        fixture.Clock.Now = Now.AddHours(4);
        fixture.Market.Prices[(InventoryGame.Cs2, "Knife")] = 849.99m;
        Assert.Single((await fixture.Sender.Send(new RefreshInventoriesCommand())).Value);

        // Unlinking a Steam account drops its items.
        await players.RemoveSteamAccountAsync(Ann, AnnTwink);
        await fixture.Sender.Send(new RefreshInventoriesCommand());
        Assert.Equal(0m, (await fixture.Sender.Send(new GetInventoryQuery(Ann, Ann))).Value.Value.Dota2);
    }

    [Fact]
    public async Task RateLimitStopsTheRunAndTooManyAlertsAreRefused()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Players.SaveSteamAsync(new SteamAccount(Ann, AnnMain, true, Now, null));
        fixture.Market.Limited = true;
        await fixture.Sender.Send(new RefreshInventoriesCommand());
        Assert.Equal(1, fixture.Market.InventoryCalls);
        Assert.Empty(await fixture.Store.ScansAsync([AnnMain]));

        for (int index = 0; index < InventoryValuation.MaxWatches; index++)
            Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Dota2, "Item " + index, "1.5"))).IsSuccess);
        Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Dota2, "One more", "1"))).IsFailure);
        Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Dota2, "Item 3", "2,25"))).IsSuccess); // a new target
        var watches = await fixture.Store.WatchesAsync(Ann);
        Assert.Equal(2.25m, watches.Single(watch => watch.MarketHashName == "Item 3").Target);
        await fixture.Sender.Send(new RemovePriceWatchCommand(Bob, watches[0].Id)); // not Bob's
        await fixture.Sender.Send(new RemovePriceWatchCommand(Ann, watches[0].Id));
        Assert.Equal(InventoryValuation.MaxWatches - 1, (await fixture.Store.WatchesAsync(Ann)).Count);
    }

    [Fact]
    public void AmountsConvertWithTheDailyRates()
    {
        var rates = new ExchangeRates(0.92m, 41.5m, Now);
        Assert.Equal(10m, InventoryValuation.Convert(10m, InventoryCurrency.Usd, null));
        Assert.Null(InventoryValuation.Convert(10m, InventoryCurrency.Eur, null));
        Assert.Equal(9.20m, InventoryValuation.Convert(10m, InventoryCurrency.Eur, rates));
        Assert.Equal(51.46m, InventoryValuation.Convert(1.24m, InventoryCurrency.Uah, rates)); // 51.46
        // An alert in hryvnias: 1000 ₴ is about $24.10.
        var watch = Watch(InventoryGame.Cs2, "AK", 1000m) with { Currency = InventoryCurrency.Uah };
        Assert.True(InventoryValuation.ShouldAlert(watch, 24.09m, rates));
        Assert.False(InventoryValuation.ShouldAlert(watch, 24.12m, rates));
        Assert.False(InventoryValuation.ShouldAlert(watch, 1m, null)); // waits for rates
    }

    [Fact]
    public void PicturesComeFromSteamOrStayAsGiven()
    {
        Assert.Equal("https://community.cloudflare.steamstatic.com/economy/image/abc-_1/96fx96f", InventoryValuation.IconUrl("abc-_1"));
        Assert.Equal("/preview/items/1.svg", InventoryValuation.IconUrl("/preview/items/1.svg"));
        Assert.Null(InventoryValuation.IconUrl(""));
    }

    [Fact]
    public async Task CurrencyPicturesAndAlertsInTheMembersCurrency()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Players.SaveSteamAsync(new SteamAccount(Ann, AnnMain, true, Now, null));
        fixture.Market.Inventories[(AnnMain, InventoryGame.Cs2)] = new InventoryRead(InventoryStatus.Ok, [new(AnnMain, InventoryGame.Cs2, "AK", "AK", "akicon", 1, true)]);
        fixture.Market.Prices[(InventoryGame.Cs2, "AK")] = 20m;
        fixture.Market.Prices[(InventoryGame.Cs2, "Knife")] = 100m;
        fixture.Market.Icons[(InventoryGame.Cs2, "Knife")] = "knifeicon";

        await fixture.Sender.Send(new SetInventoryCurrencyCommand(Ann, InventoryCurrency.Uah));
        Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Cs2, "Knife", "4200"))).IsSuccess); // 4150 ₴ now
        Assert.True((await fixture.Sender.Send(new AddPriceWatchCommand(Ann, 1, InventoryGame.Cs2, "AK", "800"))).IsSuccess); // 830 ₴ now
        var alert = Assert.Single((await fixture.Sender.Send(new RefreshInventoriesCommand())).Value);
        Assert.Equal("Knife", alert.Watch.MarketHashName);
        Assert.Equal(4150m, alert.Price);
        Assert.Equal(InventoryCurrency.Uah, alert.Watch.Currency);
        Assert.Equal("knifeicon", alert.Icon);
        Assert.Equal(1, fixture.Market.IconCalls); // the AK's picture is known from the inventory
        Assert.Equal(1, fixture.Rates.Calls);
        await fixture.Sender.Send(new RefreshInventoriesCommand());
        Assert.Equal(1, fixture.Rates.Calls); // rates are read twice a day at most
        Assert.Equal(1, fixture.Market.IconCalls);

        var view = (await fixture.Sender.Send(new GetInventoryQuery(Ann, Ann))).Value;
        Assert.Equal(InventoryCurrency.Uah, view.Currency);
        Assert.Equal(41.5m, view.Rates!.UahPerUsd);
        Assert.Equal(["akicon", "knifeicon"], view.Watches.OrderBy(watch => watch.Watch.MarketHashName).Select(watch => watch.Icon));
        Assert.Equal(InventoryCurrency.Usd, (await fixture.Sender.Send(new GetInventoryQuery(Bob, Bob))).Value.Currency);
    }

    [Fact]
    public async Task RefreshKeepsTagsAndUsesSpareReadsForNamesInOtherLanguages()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Players.SaveSteamAsync(new SteamAccount(Ann, AnnMain, true, Now, null));
        var dota = InventoryGame.Dota2;
        InventoryItem Blade(string name) => new(AnnMain, dota, "Axe Blade", name, null, 1, true)
        {
            Tags = [new("Hero", "npc_dota_hero_axe"), new("Rarity", "Rarity_Rare")]
        };
        fixture.Market.Inventories[(AnnMain, dota)] = new InventoryRead(InventoryStatus.Ok, [Blade("Axe Blade")])
        {
            TagNames = [new(dota, "Hero", "", "en", "Hero", null), new(dota, "Hero", "npc_dota_hero_axe", "en", "Axe", null),
                new(dota, "Rarity", "Rarity_Rare", "en", "Rare", "4b69ff")]
        };
        fixture.Market.Translations[(AnnMain, dota, "uk")] = new InventoryRead(InventoryStatus.Ok, [Blade("Клинок Акса")])
        {
            TagNames = [new(dota, "Hero", "", "uk", "Герой", null), new(dota, "Rarity", "Rarity_Rare", "uk", "Рідкісний", null)]
        };
        fixture.Market.Prices[(dota, "Axe Blade")] = 2m;

        await fixture.Sender.Send(new RefreshInventoriesCommand());
        // Two English reads (one account, two games), then two of the four spare reads: the Dota 2 items in Ukrainian and Russian.
        Assert.Equal(2, fixture.Market.InventoryCalls);
        Assert.Equal([(AnnMain, dota, "uk"), (AnnMain, dota, "ru")], fixture.Market.LanguageCalls);
        await fixture.Sender.Send(new RefreshInventoriesCommand());
        Assert.Equal(2, fixture.Market.LanguageCalls.Count); // Russian gave no names, but it's not asked again for 12 hours

        var uk = (await fixture.Sender.Send(new GetInventoryQuery(Ann, Ann, "uk"))).Value;
        var item = Assert.Single(uk.Value.Items);
        Assert.Equal(("Клинок Акса", "Axe Blade", 2), (item.Name, item.MarketHashName, item.Tags.Count));
        Assert.Equal("Рідкісний", uk.Catalog.TagLabel(dota, "Rarity", "Rarity_Rare"));
        Assert.Equal("4b69ff", uk.Catalog.TagColor(dota, "Rarity", "Rarity_Rare")); // the colour from the English read
        Assert.Equal("Axe", uk.Catalog.TagLabel(dota, "Hero", "npc_dota_hero_axe")); // English where Steam gave no other name
        Assert.Equal("Герой", uk.Catalog.CategoryLabel(dota, "Hero"));
        Assert.Equal("Axe Blade", Assert.Single((await fixture.Sender.Send(new GetInventoryQuery(Ann, Ann, "ru"))).Value.Value.Items).Name);

        // The alert picker: every known item kind, without who holds it, with its price and names.
        var known = Assert.Single((await fixture.Sender.Send(new GetItemPickerQuery("uk"))).Value.Items);
        Assert.Equal(("Клинок Акса", 2m, 1), (known.Name, known.Unit, known.Count));
        Assert.Equal(2, known.Tags.Count);
    }

    private static PriceWatch Watch(InventoryGame game, string name, decimal target) => new(Guid.NewGuid(), Ann, 1, game, name, target, Now, null);

    private sealed class FakeMarket : ISteamMarket
    {
        public Dictionary<(string, InventoryGame), InventoryRead> Inventories { get; } = [];
        public Dictionary<(InventoryGame, string), decimal> Prices { get; } = [];
        public int InventoryCalls { get; private set; }
        public int PriceCalls { get; private set; }
        public bool Limited { get; set; }

        /// <summary>Reads in other languages than English, by account, game and language.</summary>
        public Dictionary<(string, InventoryGame, string), InventoryRead> Translations { get; } = [];
        public List<(string SteamId, InventoryGame Game, string Language)> LanguageCalls { get; } = [];

        public Task<InventoryRead> GetInventoryAsync(string steamId, InventoryGame game, string language, CancellationToken cancellationToken)
        {
            if (language != "en")
            {
                LanguageCalls.Add((steamId, game, language));
                return Task.FromResult(Limited ? new InventoryRead(InventoryStatus.Failed, [], true)
                    : Translations.GetValueOrDefault((steamId, game, language)) ?? new InventoryRead(InventoryStatus.Ok, []));
            }
            InventoryCalls++;
            return Task.FromResult(Limited ? new InventoryRead(InventoryStatus.Failed, [], true)
                : Inventories.GetValueOrDefault((steamId, game)) ?? new InventoryRead(InventoryStatus.Ok, []));
        }

        public Dictionary<(InventoryGame, string), string> Icons { get; } = [];
        public int IconCalls { get; private set; }

        public Task<IconLookup> GetIconAsync(InventoryGame game, string marketHashName, CancellationToken cancellationToken)
        {
            IconCalls++;
            return Task.FromResult(Limited ? new IconLookup(PriceLookupStatus.RateLimited, null)
                : new IconLookup(Icons.TryGetValue((game, marketHashName), out var icon) ? PriceLookupStatus.Ok : PriceLookupStatus.NoPrice, icon));
        }

        public Task<PriceLookup> GetPriceAsync(InventoryGame game, string marketHashName, CancellationToken cancellationToken)
        {
            PriceCalls++;
            return Task.FromResult(Limited ? new PriceLookup(PriceLookupStatus.RateLimited, null)
                : Prices.TryGetValue((game, marketHashName), out decimal price) ? new PriceLookup(PriceLookupStatus.Ok, price) : new PriceLookup(PriceLookupStatus.NoPrice, null));
        }
    }

    private sealed class FakeRates : IExchangeRateSource
    {
        public ExchangeRates? Rates { get; set; } = new(0.92m, 41.5m, DateTimeOffset.MinValue);
        public int Calls { get; private set; }

        public Task<ExchangeRates?> GetAsync(CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(Rates);
        }
    }

    private sealed class MovableClock : IClock
    {
        public DateTimeOffset Now { get; set; } = InventoryValueTests.Now;
        public DateTimeOffset UtcNow => Now;
    }

    private sealed class Fixture : IDisposable
    {
        public SqliteTestDatabase Database { get; private set; } = null!;
        private ServiceProvider application = null!;
        public ISender Sender => application.GetRequiredService<ISender>();
        public IInventoryStore Store => Database.Services.GetRequiredService<IInventoryStore>();
        public IPlayerGameStore Players => Database.Services.GetRequiredService<IPlayerGameStore>();
        public FakeMarket Market { get; } = new();
        public FakeRates Rates { get; } = new();
        public MovableClock Clock { get; } = new();

        public static async Task<Fixture> CreateAsync()
        {
            var fixture = new Fixture { Database = await SqliteTestDatabase.CreateAsync() };
            fixture.application = new ServiceCollection().AddLogging()
                .AddSingleton(fixture.Store)
                .AddSingleton(fixture.Players)
                .AddSingleton<ISteamMarket>(fixture.Market)
                .AddSingleton<IExchangeRateSource>(fixture.Rates)
                .AddSingleton<IClock>(fixture.Clock)
                .AddApplication().BuildServiceProvider();
            return fixture;
        }

        public void Dispose()
        {
            application?.Dispose();
            Database?.Dispose();
        }
    }
}
