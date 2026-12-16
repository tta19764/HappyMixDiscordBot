using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Inventory;
using HappyMix.Bot.Web;
using HappyMix.Infrastructure.Steam;
using Microsoft.AspNetCore.WebUtilities;

namespace HappyMix.Application.Tests.Inventory;

public sealed class ItemSearchTests
{
    private static readonly InventoryGame Dota = InventoryGame.Dota2;

    private static ValuedItem Item(string name, decimal? price, params (string Category, string Value)[] tags) =>
        new(Dota, name, name, null, 1, true, price) { Tags = tags.Select(tag => new ItemTag(tag.Category, tag.Value)).ToArray() };

    private static readonly ValuedItem[] Items =
    [
        Item("Axe Blade", 2m, ("Hero", "npc_dota_hero_axe"), ("Rarity", "Rarity_Rare"), ("Slot", "weapon")),
        Item("Axe Helm", 9m, ("Hero", "npc_dota_hero_axe"), ("Rarity", "Rarity_Immortal"), ("Slot", "head")),
        Item("Lina Cape", 1m, ("Hero", "npc_dota_hero_lina"), ("Rarity", "Rarity_Rare"), ("Slot", "back")),
        Item("Pudge Hook", 30m, ("Hero", "npc_dota_hero_pudge"), ("Rarity", "Rarity_Arcana"), ("Slot", "weapon")),
        Item("Uncommon Ward", 0.1m, ("Rarity", "Rarity_Uncommon"))
    ];

    private static IReadOnlyDictionary<string, IReadOnlySet<string>> Picks(params string[] raw) => ItemSearch.Parse(raw, Dota);

    [Fact]
    public void PicksKeepOnlyTheGamesFacetsEachOnce()
    {
        var picked = Picks("Hero:npc_dota_hero_axe", "Hero:npc_dota_hero_axe", "Hero:npc_dota_hero_lina", "Exterior:WearCategory0", "Rarity:", ":x", "nonsense");
        Assert.Equal(["Hero"], picked.Keys);
        Assert.Equal(["Hero:npc_dota_hero_axe", "Hero:npc_dota_hero_lina"], ItemSearch.Format(picked));
        Assert.Empty(ItemSearch.Toggle(Picks("Slot:head"), "Slot", "head"));
        Assert.Equal(["Slot:head", "Slot:weapon"], ItemSearch.Format(ItemSearch.Toggle(Picks("Slot:head"), "Slot", "weapon")));
    }

    [Fact]
    public void PicksInOneFacetWidenAndAcrossFacetsNarrow()
    {
        string[] Names(params string[] raw) => ItemSearch.WithTags(Items, Picks(raw)).Select(item => item.Name).ToArray();
        Assert.Equal(["Axe Blade", "Axe Helm", "Lina Cape"], Names("Hero:npc_dota_hero_axe", "Hero:npc_dota_hero_lina"));
        Assert.Equal(["Axe Blade", "Lina Cape"], Names("Hero:npc_dota_hero_axe", "Hero:npc_dota_hero_lina", "Rarity:Rarity_Rare"));
        Assert.Equal(Items.Length, Names().Length);
    }

    [Fact]
    public void FacetCountsFollowThePicksInOtherFacets()
    {
        var facets = ItemSearch.Facets(Items, Dota, Picks("Rarity:Rarity_Rare"), ItemCatalog.Empty);
        Assert.Equal(["Hero", "Rarity", "Slot"], facets.Select(facet => facet.Category)); // facet order; no Quality or Type tags here
        var heroes = facets[0].Values.ToDictionary(value => value.Value, value => value.Count);
        Assert.Equal(new Dictionary<string, int> { ["npc_dota_hero_axe"] = 1, ["npc_dota_hero_lina"] = 1 }, heroes);
        // The picked facet counts as if it weren't picked, so its other values can still be added.
        var rarities = facets[1].Values;
        Assert.Equal(["Rarity_Uncommon", "Rarity_Rare", "Rarity_Immortal", "Rarity_Arcana"], rarities.Select(value => value.Value)); // common to rarest
        Assert.Equal([1, 2, 1, 1], rarities.Select(value => value.Count));
        Assert.True(rarities.Single(value => value.Value == "Rarity_Rare").Selected);
        // A picked value no item has any more still shows, so it can be taken away.
        var gone = ItemSearch.Facets(Items, Dota, Picks("Hero:npc_dota_hero_invoker"), ItemCatalog.Empty);
        Assert.Contains(gone.Single(facet => facet.Category == "Hero").Values, value => value is { Value: "npc_dota_hero_invoker", Count: 0, Selected: true });
    }

    [Fact]
    public void CardsShowTheUsefulTagsAndExteriorsSortByWear()
    {
        Assert.Equal(["Hero", "Rarity", "Slot"],
            ItemSearch.CardTags(Dota, [new("Slot", "weapon"), new("Quality", "unique"), new("Rarity", "Rarity_Rare"), new("Hero", "npc_dota_hero_axe")]).Select(tag => tag.Category));
        ValuedItem Gun(string name, int wear) => new(InventoryGame.Cs2, name, name, null, 1, true, 1m) { Tags = [new("Exterior", "WearCategory" + wear)] };
        var exteriors = ItemSearch.Facets([Gun("a", 4), Gun("b", 0), Gun("c", 2)], InventoryGame.Cs2, Picks(), ItemCatalog.Empty).Single().Values;
        Assert.Equal(["WearCategory0", "WearCategory2", "WearCategory4"], exteriors.Select(value => value.Value));
    }

    [Fact]
    public void ListStateRoundTripsThroughTheAddress()
    {
        var read = ItemQuery.Read(QueryHelpers.ParseQuery("?sort=price&q=%20axe%20&show=priced&min=1,50&hide=1&t=Hero:npc_dota_hero_axe&t=Bad:x&per=24&page=3"), Dota);
        Assert.Equal(("price", "axe", "priced", 1.50m, true, 24, 3), (read.Sort, read.Search, read.Show, read.Min, read.Hide, read.PerPage, read.Page));
        Assert.Equal(["Hero:npc_dota_hero_axe"], ItemSearch.Format(read.Tags));
        Assert.Equal("sort=price&q=axe&show=priced&min=1.50&hide=1&t=Hero%3Anpc_dota_hero_axe&per=24&page=3", read.ToQuery());
        Assert.Equal(read.ToQuery(), ItemQuery.Read(QueryHelpers.ParseQuery(read.ToQuery()), Dota).ToQuery()); // "hide=1" is read back as on
        Assert.True(ItemQuery.Read(QueryHelpers.ParseQuery("hide=true"), null).Hide);

        var odd = ItemQuery.Read(QueryHelpers.ParseQuery("sort=up&show=x&per=7&page=-2&min=abc&t=Hero:npc_dota_hero_axe"), null);
        Assert.Equal("", odd.ToQuery()); // all back to the defaults; tags need a game
    }

    [Fact]
    public void PagesShowTheEndsAndTheNeighboursAndLinksKeepTheRest()
    {
        var many = Enumerable.Range(1, 480).Select(index => Item($"Item {index:000}", index)).ToArray();
        ItemList On(int page) => new(new ItemQuery { Game = Dota, Sort = "name", PerPage = 24, Page = page }, many, ItemCatalog.Empty, 1, "/inventory/1/items/dota-2", "#items");
        Assert.Equal([1, null, 8, 9, 10, 11, 12, null, 20], On(10).Pages);
        Assert.Equal([1, 2, 3, null, 20], On(1).Pages);
        Assert.Equal([1, 2, 3, 4, 5, 6, null, 20], On(4).Pages); // a gap of one page shows that page instead
        Assert.Equal(20, On(99).CurrentPage); // past the end: the last page
        Assert.Equal("Item 217", On(10).PageItems[0].Name);

        var list = new ItemList(new ItemQuery { Game = Dota, Sort = "price", Search = "axe", Tags = Picks("Hero:npc_dota_hero_axe"), Page = 2 }, Items,
            ItemCatalog.Empty, 1, "/inventory/1/items/dota-2", "#items");
        Assert.Equal("/inventory/1/items/dota-2?sort=price&q=axe&t=Hero%3Anpc_dota_hero_axe#items", list.PageLink(1));
        Assert.Equal("/inventory/1/items/dota-2?sort=name&q=axe&t=Hero%3Anpc_dota_hero_axe#items", list.SortLink("name")); // a new order starts at page 1
        Assert.Equal("/inventory/1/items/dota-2?sort=price&q=axe#items", list.ToggleLink("Hero", "npc_dota_hero_axe"));
        Assert.Equal("/inventory/1/items/dota-2?clear=1&sort=price#items", list.ClearLink);
        Assert.Equal(["Axe Helm", "Axe Blade"], list.Matching.Select(item => item.Name));
    }

    [Fact]
    public void MinimumPriceIsTypedInTheShownCurrency()
    {
        // 40 ₴ is 1 US dollar here: items of at least $1 each pass.
        var list = new ItemList(new ItemQuery { Game = Dota, Min = 40m }, Items, ItemCatalog.Empty, 1 / 40m, "/x", "#items");
        Assert.Equal(["Pudge Hook", "Axe Helm", "Axe Blade", "Lina Cape"], list.Matching.Select(item => item.Name));
    }

    [Fact]
    public void MarketPagePictureIsItsFirstSteamItemImage()
    {
        const string html = """<link rel="preload" as="image" href="https://cdn.fastly.steamstatic.com/steamcommunity/public/ssr/assets/DfnAe-hE.png"/>"""
            + """<link rel="preload" as="image" href="https://community.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyd"/>"""
            + """<img src="https://community.fastly.steamstatic.com/economy/image/other_icon_hash_that_is_long_enough_here"/>""";
        Assert.Equal("i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyd", SteamMarket.PageIcon(html));
        Assert.Null(SteamMarket.PageIcon("<html>Page Not Found</html>"));
    }
}
