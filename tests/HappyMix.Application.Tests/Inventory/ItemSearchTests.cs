using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Inventory;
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
    public void MarketPagePictureIsItsFirstSteamItemImage()
    {
        const string html = """<link rel="preload" as="image" href="https://cdn.fastly.steamstatic.com/steamcommunity/public/ssr/assets/DfnAe-hE.png"/>"""
            + """<link rel="preload" as="image" href="https://community.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyd"/>"""
            + """<img src="https://community.fastly.steamstatic.com/economy/image/other_icon_hash_that_is_long_enough_here"/>""";
        Assert.Equal("i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyd", SteamMarket.PageIcon(html));
        Assert.Null(SteamMarket.PageIcon("<html>Page Not Found</html>"));
    }
}
