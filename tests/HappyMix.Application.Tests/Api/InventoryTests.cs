using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Players;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class InventoryTests
{
    private const string Proven = "76561198000000001", NotProven = "76561198000000002";
    private const string Rifle = "AK-47 | Redline (Field-Tested)", Case = "Fracture Case", Medal = "Service Medal", Blade = "Blade of Test";

    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    private static async Task<HttpStatusCode> SendAsync(HttpClient client, HttpMethod method, string path, object? body = null)
    {
        using var request = new HttpRequestMessage(method, Base + path) { Content = body is null ? null : JsonContent.Create(body, options: ApiJson.Options) };
        using var answer = await client.SendAsync(request);
        return answer.StatusCode;
    }

    /// <summary>The member holds 2 rifles at $10, 5 cases with no price yet, a medal that can't be sold and a blade at $4.</summary>
    private static async Task<(ApiFixture Fixture, HttpClient Client, IInventoryStore Store)> StartAsync()
    {
        var fixture = await CreateAsync();
        var players = fixture.Services.GetRequiredService<IPlayerGameStore>();
        var store = fixture.Services.GetRequiredService<IInventoryStore>();
        var now = DateTimeOffset.UtcNow;
        await players.SaveSteamAsync(new SteamAccount(Member, Proven, true, now, null) { IsMain = true });
        await players.SaveSteamAsync(new SteamAccount(Member, NotProven, false, now, null) { Label = "Second" });
        InventoryItem Item(InventoryGame game, string name, int count, bool sellable = true, params ItemTag[] tags) => new(Proven, game, name, name, "icon", count, sellable) { Tags = tags };
        InventoryItem[] cs2 = [Item(InventoryGame.Cs2, Rifle, 2, true, new ItemTag("Rarity", "Rarity_Rare_Weapon"), new ItemTag("Type", "Rifle")), Item(InventoryGame.Cs2, Case, 5, true, new ItemTag("Type", "Case")),
            Item(InventoryGame.Cs2, Medal, 1, false)];
        InventoryItem[] dota = [Item(InventoryGame.Dota2, Blade, 1, true, new ItemTag("Hero", "npc_dota_hero_axe"))];
        await store.SaveScanAsync(new InventoryScan(Proven, InventoryGame.Cs2, InventoryStatus.Ok, now, 8), cs2);
        await store.SaveScanAsync(new InventoryScan(Proven, InventoryGame.Dota2, InventoryStatus.Ok, now, 1), dota);
        await store.SaveCatalogAsync(InventoryGame.Cs2, "en", cs2, [new TagName(InventoryGame.Cs2, "Type", "Rifle", "en", "Rifle", null), new TagName(InventoryGame.Cs2, "Rarity", "Rarity_Rare_Weapon", "en", "Mil-Spec", "4b69ff")]);
        await store.SaveCatalogAsync(InventoryGame.Dota2, "en", dota, [new TagName(InventoryGame.Dota2, "Hero", "npc_dota_hero_axe", "en", "Axe", null)]);
        await store.SavePriceAsync(new MarketPrice(InventoryGame.Cs2, Rifle, 10m, now));
        await store.SavePriceAsync(new MarketPrice(InventoryGame.Dota2, Blade, 4m, now));
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        await store.SaveSnapshotAsync(new InventorySnapshot(Member, today.AddDays(-7), 15m, 4m));
        await store.SaveSnapshotAsync(new InventorySnapshot(Member, today, 20m, 4m));
        return (fixture, await fixture.SignInAsync(Member), store);
    }

    [Fact]
    public async Task ShowsTheValueInTheChosenCurrency()
    {
        var (fixture, client, store) = await StartAsync();
        await using var _ = fixture;
        var mine = await GetAsync<InventorySummary>(client, "inventory");
        Assert.Equal((24m, 20m, 4m, 5, 5m), (mine.Total, mine.Cs2, mine.Dota2, mine.Unpriced, mine.Changes.Week));
        Assert.Equal([Rifle, Blade], mine.Best.Select(item => item.MarketName));
        Assert.Equal([true, false], mine.Accounts.Select(account => account.Counted));

        // No rates yet: still dollars, and it says so.
        Assert.Equal(HttpStatusCode.NoContent, await SendAsync(client, HttpMethod.Put, "inventory/currency", new CurrencyChoice(InventoryCurrency.Uah)));
        Assert.Equal((InventoryCurrency.Uah, InventoryCurrency.Usd), ((await GetAsync<InventorySummary>(client, "inventory")).Money is var money ? (money.Chosen, money.Shown) : default));
        await store.SaveRatesAsync(new ExchangeRates(0.5m, 40m, DateTimeOffset.UtcNow));
        var converted = await GetAsync<InventorySummary>(client, "inventory");
        Assert.Equal((InventoryCurrency.Uah, 960m, 200m), (converted.Money.Shown, converted.Total, converted.Changes.Week));
        // The lowest price is in that currency too.
        Assert.Equal(Rifle, Assert.Single((await GetAsync<ItemPage>(client, "inventory/items?min=200")).Items).MarketName);
    }

    [Fact]
    public async Task ATradeLinkIsSeenOnlyWithTheInventory()
    {
        var (fixture, client, store) = await StartAsync();
        await using var _ = fixture;
        const string Link = "https://steamcommunity.com/tradeoffer/new/?partner=39734273&token=aB-_1234";
        Task<HttpStatusCode> SaveAsync(string link) => SendAsync(client, HttpMethod.Put, "inventory/trade-link", new TradeLinkInput(link));
        async Task<string[]> LinksAsync(HttpClient reader, string query = "") =>
            [.. (await GetAsync<InventorySummary>(reader, "inventory" + query)).Accounts.Select(account => account.TradeUrl ?? "none")];

        // Not a link, an account that isn't proven, someone else's.
        foreach (string wrong in new[] { "hello", "https://example.com/tradeoffer/new/?partner=39734273&token=aB", "https://steamcommunity.com/tradeoffer/new/?partner=39734273",
            Link.Replace("273&", "274&", StringComparison.Ordinal), Link.Replace("partner=3", "partner=4", StringComparison.Ordinal) })
            Assert.Equal(HttpStatusCode.UnprocessableEntity, await SaveAsync(wrong));
        Assert.Equal(HttpStatusCode.NoContent, await SaveAsync(" " + Link));
        Assert.Equal([Link, "none"], await LinksAsync(client));

        // Other changes of the account keep it.
        var players = fixture.Services.GetRequiredService<IPlayerGameStore>();
        await players.SaveSteamAsync((await players.GetSteamAsync(Member))! with { TradeToken = null, Label = "Mine" });
        using var other = await fixture.SignInAsync(Admin);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SendAsync(other, HttpMethod.Get, $"inventory?member={Member}"));
        await store.SetSharedAsync(Member, true);
        Assert.Equal([Link], await LinksAsync(other, $"?member={Member}"));

        // Nobody removes another's.
        await SendAsync(other, HttpMethod.Delete, $"inventory/trade-link/{Proven}");
        Assert.Equal([Link, "none"], await LinksAsync(client));
        Assert.Equal(HttpStatusCode.NoContent, await SendAsync(client, HttpMethod.Delete, $"inventory/trade-link/{Proven}"));
        Assert.Equal(["none", "none"], await LinksAsync(client));
    }

    [Fact]
    public async Task TellsWhichItemsBecameMoreOrLessExpensive()
    {
        var (fixture, client, store) = await StartAsync();
        await using var _ = fixture;
        // Only today's prices: nothing to compare yet.
        var first = await GetAsync<ItemChanges>(client, "inventory/changes");
        Assert.Equal((0, 0, 2), (first.Rose, first.Fell, first.Waiting));
        Assert.Equal(DateOnly.FromDateTime(DateTime.UtcNow), first.KeptSince);

        var now = DateTimeOffset.UtcNow;
        async Task PricedAsync(string name, InventoryGame game, params (int Ago, decimal Price)[] prices)
        {
            foreach (var (ago, price) in prices)
                await store.SavePriceAsync(new MarketPrice(game, name, price, now.AddDays(-ago)));
        }
        await PricedAsync(Rifle, InventoryGame.Cs2, (150, 1m), (30, 5m), (8, 8m), (3, 9m), (0, 10m));
        await PricedAsync(Blade, InventoryGame.Dota2, (2, 5m), (0, 4m));

        // The rifle a week ago is its price from eight days ago, for both of them; the blade isn't known that long.
        var week = await GetAsync<ItemChanges>(client, "inventory/changes?days=7");
        var rifle = Assert.Single(week.Risers);
        Assert.Equal((Rifle, 8m, 10m, 4m, 25m), (rifle.Item.MarketName, rifle.Before, rifle.Now, rifle.Total, rifle.Percent));
        var blade = Assert.Single(week.Fallers);
        Assert.Equal((-1m, -20m, DateOnly.FromDateTime(now.UtcDateTime).AddDays(-2)), (blade.Total, blade.Percent, blade.Since));
        Assert.Equal((4m, -1m, 0, null), (week.Up, week.Down, week.Waiting, week.KeptSince));

        Assert.Equal(100m, Assert.Single((await GetAsync<ItemChanges>(client, "inventory/changes?days=30")).Risers).Percent);
        Assert.Equal(9m, Assert.Single((await GetAsync<ItemChanges>(client, "inventory/changes?days=1")).Risers).Before);
        Assert.Empty((await GetAsync<ItemChanges>(client, "inventory/changes?game=dota2")).Risers);
        // Days from long ago aren't kept.
        Assert.Equal(4, (await store.PriceDaysAsync([Rifle], DateOnly.MinValue)).Count);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(Base + "inventory/changes?days=0")).StatusCode);
    }

    [Fact]
    public async Task ItemsAreNarrowedByStateNameAndSteamsTags()
    {
        var (fixture, client, _) = await StartAsync();
        await using var __ = fixture;
        async Task<string[]> Names(string query) => [.. (await GetAsync<ItemPage>(client, "inventory/items?" + query)).Items.Select(item => item.MarketName)];
        Assert.Equal([Rifle, Blade, Case, Medal], await Names(""));
        Assert.Equal([Rifle, Case, Medal], await Names("game=cs2"));
        Assert.Equal([Case], await Names("show=unpriced"));
        Assert.Equal([Medal], await Names("show=unsellable"));
        Assert.Equal([Rifle, Blade, Case], await Names("show=sellable"));
        Assert.Equal([Case, Rifle, Blade, Medal], await Names("sort=count"));
        Assert.Equal([Rifle], await Names("search=red"));
        Assert.Equal([Rifle], await Names("game=cs2&tags=Type:Rifle"));

        var page = await GetAsync<ItemPage>(client, "inventory/items?game=cs2&tags=Type:Rifle");
        Assert.Equal(("4b69ff", 1, 2, 20m), (page.Items[0].Color, page.Kinds, page.Pieces, page.Total));
        var types = page.Facets.Single(facet => facet.Category == "Type").Values;
        Assert.Equal([("Case", 0m), ("Rifle", 20m)], types.Select(type => (type.Label, type.Total)));
        Assert.All(types, type => Assert.NotNull(type.ImageUrl));
        // Heroes have a portrait of their own.
        var hero = Assert.Single((await GetAsync<ItemPage>(client, "inventory/items?game=dota2")).Facets.Single(facet => facet.Category == "Hero").Values);
        Assert.Equal((4m, true), (hero.Total, hero.ImageUrl!.EndsWith("/heroes/axe.png", StringComparison.Ordinal)));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(Base + "inventory/items?page=0")).StatusCode);
    }

    [Fact]
    public async Task Cs2ItemsCanBeShownAtCsFloatsPrices()
    {
        var (fixture, client, store) = await StartAsync();
        await using var _ = fixture;
        const string Path = "inventory/items?game=cs2&prices=csFloat";
        // CSFloat didn't answer: Steam's prices, and it says so.
        var missing = await GetAsync<ItemPage>(client, Path);
        Assert.Equal((PriceSource.Steam, null, 20m), (missing.Prices, missing.PricesAt, missing.Total));

        var at = DateTimeOffset.UtcNow;
        fixture.CsFloat.List = new CsFloatPriceList(new Dictionary<string, decimal> { [Case] = 3m, [Medal] = 9m }, at);
        var page = await GetAsync<ItemPage>(client, Path);
        Assert.Equal((PriceSource.CsFloat, at, 15m), (page.Prices, page.PricesAt, page.Total));
        // The rifle isn't on CSFloat, and the medal can't be sold.
        Assert.Equal([(Case, 3m), (Rifle, null), (Medal, (decimal?)null)], page.Items.Select(item => (item.MarketName, item.Price)));
        Assert.StartsWith("https://csfloat.com/search?", page.Items[0].Url, StringComparison.Ordinal);
        Assert.All(page.Items, item => Assert.Null(item.Exact));

        // Copies with a float or something attached are priced one by one.
        var (sticker, charm) = (new ItemExtra(ExtraKind.Sticker, "Sticker | Crown (Foil)", 0, null), new ItemExtra(ExtraKind.Charm, "Charm | Lil' Ava", 0, null));
        ItemPiece[] rifles = [new("1", Rifle, 0.16, 7, [sticker, sticker with { Scraped = 0.25 }, sticker with { Scraped = 0.6 }, charm]) { Certificate = "AB" }, new("2", Rifle, 0.3, 8, [sticker with { MarketName = "Sticker | Rare" }])];
        await store.SaveScanAsync(new InventoryScan(Proven, InventoryGame.Cs2, InventoryStatus.Ok, at, 7),
            [new(Proven, InventoryGame.Cs2, Rifle, Rifle, "icon", 2, true) { Pieces = rifles }, new(Proven, InventoryGame.Cs2, Case, Case, "icon", 5, true)]);
        fixture.CsFloat.List = new CsFloatPriceList(new Dictionary<string, decimal> { [Case] = 3m, [Rifle] = 20m, [sticker.MarketName] = 100m, [charm.MarketName] = 4m }, at);
        page = await GetAsync<ItemPage>(client, Path + "&sort=price");
        // Each at the lowest price of its kind; what is attached has its own price.
        Assert.Equal([20m, 20m, 3m], page.Items.Select(item => item.Price));
        Assert.Equal((55m, 7), (page.Total, page.Pieces));
        var exact = page.Items.Single(item => item.Exact?.Id == "1").Exact!;
        Assert.Equal((0.16, 7, 20m, null, "steam://run/730//+csgo_econ_action_preview%20AB"), (exact.Wear, exact.Pattern, exact.Lowest, exact.ByFloat, exact.InspectUrl));
        Assert.Equal([("Crown (Foil)", 100m, 0), ("Crown (Foil)", 100m, 25), ("Crown (Foil)", 100m, 60), ("Lil' Ava", 4m, 0)],
            exact.Attached.Select(item => (item.Name, item.Price, item.Scraped)));

        // With Steam's prices the copies stay together, each with its float and stickers but no CSFloat prices.
        var steam = (await GetAsync<ItemPage>(client, "inventory/items?game=cs2")).Items.Single(item => item.MarketName == Rifle);
        Assert.Equal((2, 20m, null), (steam.Count, steam.Total, steam.Exact));
        Assert.Equal([("1", 0.16, 4, null), ("2", 0.3, 1, null)], steam.Copies.Select(copy => (copy.Id, copy.Wear, copy.Attached.Count, copy.Lowest)));
        Assert.All(steam.Copies.SelectMany(copy => copy.Attached), item => Assert.Null(item.Price));
        // No viewer without its key.
        Assert.All(steam.Copies, copy => Assert.Null(copy.ViewerUrl));

        // Once CSFloat was asked: the cheapest listing with a float as good. Nobody sells one as good as the second.
        await store.SaveFloatPriceAsync(new FloatPrice(Rifle, 0.16, 33.5m, "77", at));
        await store.SaveFloatPriceAsync(new FloatPrice(Rifle, 0.3, null, null, at));
        // Prices from before the key was taken away aren't renewed, so they aren't shown.
        Assert.False((await GetAsync<InventorySummary>(client, "inventory")).FloatPrices);
        Assert.All((await GetAsync<ItemPage>(client, Path)).Items, item => Assert.Null(item.Exact?.ByFloat));
        fixture.Listings.Enabled = true;
        Assert.True((await GetAsync<InventorySummary>(client, "inventory")).FloatPrices);
        page = await GetAsync<ItemPage>(client, Path + "&sort=price");
        Assert.Equal([("1", 33.5m, 33.5m, "https://csfloat.com/item/77"), ("2", 20m, null, null)],
            page.Items.Take(2).Select(item => (item.Exact!.Id, item.Price, item.Exact.ByFloat!.Price, item.Exact.ByFloat.Url)));
        Assert.Null(page.Items[1].Exact!.Attached.Single().Price);
        // Other lists keep Steam's prices.
        Assert.Equal((PriceSource.Steam, 4m), (await GetAsync<ItemPage>(client, "inventory/items?game=dota2&prices=csFloat")) is var dota ? (dota.Prices, dota.Total) : default);
        Assert.Equal(20m, (await GetAsync<ItemPage>(client, "inventory/items?game=cs2")).Total);
    }

    [Fact]
    public async Task OthersSeeOnlyWhatIsShared()
    {
        var (fixture, client, _) = await StartAsync();
        await using var __ = fixture;
        var other = await fixture.SignInAsync(Admin);
        string path = $"inventory?member={Member}";
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.GetAsync(Base + path)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.GetAsync(Base + $"inventory/items?member={Member}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(Base + "inventory?member=987654321")).StatusCode);
        Assert.Empty((await GetAsync<InventoryBoard>(other, "inventory/board")).People);

        await SendAsync(client, HttpMethod.Put, "inventory/alerts", new NewItemAlert(InventoryGame.Cs2, Rifle, "8"));
        await SendAsync(client, HttpMethod.Put, "inventory/sharing", new InventorySharing(true));
        var shown = await GetAsync<InventorySummary>(other, path);
        // Neither the alerts nor the account that isn't proven.
        Assert.Equal((false, 24m, 0), (shown.IsMine, shown.Total, shown.Alerts));
        Assert.True(Assert.Single(shown.Accounts).Counted);
        Assert.All((await GetAsync<ItemPage>(other, $"inventory/items?member={Member}")).Items, item => Assert.False(item.HasAlert));
        Assert.Equal((Member, 24m, 5m), Assert.Single((await GetAsync<InventoryBoard>(other, "inventory/board")).People) is var owner ? (owner.UserId, owner.Total, owner.Week) : default);
    }

    [Fact]
    public async Task ARemovedAlertComesBackAsItWas()
    {
        var (fixture, client, store) = await StartAsync();
        await using var _ = fixture;
        await store.SaveRatesAsync(new ExchangeRates(0.5m, 40m, DateTimeOffset.UtcNow));
        await SendAsync(client, HttpMethod.Put, "inventory/currency", new CurrencyChoice(InventoryCurrency.Eur));
        Assert.Equal(HttpStatusCode.NoContent, await SendAsync(client, HttpMethod.Put, "inventory/alerts", new NewItemAlert(InventoryGame.Cs2, Rifle, "5,50")));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SendAsync(client, HttpMethod.Put, "inventory/alerts", new NewItemAlert(InventoryGame.Cs2, Rifle, "cheap")));
        var alert = Assert.Single((await GetAsync<ItemAlerts>(client, "inventory/alerts")).Alerts);
        Assert.Equal((5.5m, InventoryCurrency.Eur, 5m, true), (alert.Target, alert.Currency, alert.Price, alert.Reached));
        Assert.True((await GetAsync<ItemPage>(client, "inventory/market?search=redline")).Items.Single().HasAlert);

        await SendAsync(client, HttpMethod.Delete, $"inventory/alerts/{alert.Id}");
        // The currency changed in between; the alert keeps its own.
        await SendAsync(client, HttpMethod.Put, "inventory/currency", new CurrencyChoice(InventoryCurrency.Usd));
        var other = await fixture.SignInAsync(Admin);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SendAsync(other, HttpMethod.Post, $"inventory/alerts/{alert.Id}/restore"));
        Assert.Equal(HttpStatusCode.NoContent, await SendAsync(client, HttpMethod.Post, $"inventory/alerts/{alert.Id}/restore"));
        Assert.Equal(alert, Assert.Single((await GetAsync<ItemAlerts>(client, "inventory/alerts")).Alerts));
    }

    [Fact]
    public async Task TheLineTellsWhenOnesOwnItemsAreRead()
    {
        var (fixture, client, _) = await StartAsync();
        await using var __ = fixture;
        var line = await GetAsync<InventoryLine>(client, "inventory/queue?mine=true");
        Assert.Equal((1, 1, 2), (line.Prices, line.Mine, line.Priced));
        Assert.Equal((1, line.EveryMinutes, Case), Assert.Single(line.First) is var first ? (first.Place, first.Minutes, first.Name) : default);
        Assert.Empty((await GetAsync<InventoryLine>(await fixture.SignInAsync(Admin), "inventory/queue?mine=true")).First);
    }
}
