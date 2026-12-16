using HappyMix.Application.Abstractions.Inventory;

namespace HappyMix.Application.Inventory;

/// <summary>One choice in a facet: a tag value, its name in the page language, how many items have it, and whether it's picked.</summary>
public sealed record FacetValue(string Value, string Label, int Count, bool Selected, string? Color);

/// <summary>A facet of the game item search: one Steam tag category ("Hero", "Exterior"…) and its values.</summary>
public sealed record FacetGroup(string Category, string Label, IReadOnlyList<FacetValue> Values)
{
    public int SelectedCount => Values.Count(value => value.Selected);
}

/// <summary>
/// The game item search, like the Steam Community Market's per-game filters: items are narrowed by Steam's own tags.
/// Values picked in one category widen the search (any of them); picks in different categories narrow it (all of them).
/// </summary>
public static class ItemSearch
{
    /// <summary>The facets of each game, in the order the Steam Market shows them.</summary>
    public static IReadOnlyList<string> FacetsOf(InventoryGame game) => game == InventoryGame.Dota2
        ? ["Hero", "Rarity", "Quality", "Type", "Slot"]
        : ["Type", "Weapon", "Exterior", "Quality", "Rarity", "ItemSet"];

    /// <summary>At most this many tag values can be picked at once.</summary>
    public const int MaxPicked = 40;

    /// <summary>Picked tags from the address ("Hero:npc_dota_hero_axe"): only the game's facets, each value once.</summary>
    public static IReadOnlyDictionary<string, IReadOnlySet<string>> Parse(IEnumerable<string?>? raw, InventoryGame game)
    {
        var facets = FacetsOf(game);
        var picked = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        int count = 0;
        foreach (string? text in raw ?? [])
        {
            if (text is null || text.IndexOf(':', StringComparison.Ordinal) is not (> 0 and var colon))
                continue;
            string category = text[..colon], value = text[(colon + 1)..];
            if (!facets.Contains(category) || value.Length is 0 or > 120 || count >= MaxPicked)
                continue;
            if (!picked.TryGetValue(category, out var values))
                picked[category] = values = new HashSet<string>(StringComparer.Ordinal);
            if (values.Add(value))
                count++;
        }
        return picked.ToDictionary(pair => pair.Key, pair => (IReadOnlySet<string>)pair.Value, StringComparer.Ordinal);
    }

    /// <summary>The picked tags as address values, in facet order.</summary>
    public static IEnumerable<string> Format(IReadOnlyDictionary<string, IReadOnlySet<string>> picked) =>
        picked.OrderBy(pair => pair.Key, StringComparer.Ordinal).SelectMany(pair => pair.Value.Order(StringComparer.Ordinal).Select(value => pair.Key + ":" + value));

    /// <summary>The picks with one tag added or taken away.</summary>
    public static IReadOnlyDictionary<string, IReadOnlySet<string>> Toggle(IReadOnlyDictionary<string, IReadOnlySet<string>> picked, string category, string value)
    {
        var copy = picked.ToDictionary(pair => pair.Key, pair => new HashSet<string>(pair.Value, StringComparer.Ordinal), StringComparer.Ordinal);
        if (!copy.TryGetValue(category, out var values))
            copy[category] = values = new HashSet<string>(StringComparer.Ordinal);
        if (!values.Remove(value))
            values.Add(value);
        return copy.Where(pair => pair.Value.Count > 0).ToDictionary(pair => pair.Key, pair => (IReadOnlySet<string>)pair.Value, StringComparer.Ordinal);
    }

    /// <summary>Whether an item has, in every picked category but <paramref name="except"/>, one of the picked values.</summary>
    public static bool Matches(IReadOnlyList<ItemTag> tags, IReadOnlyDictionary<string, IReadOnlySet<string>> picked, string? except = null) =>
        picked.All(pair => pair.Key == except || pair.Value.Count == 0 || tags.Any(tag => tag.Category == pair.Key && pair.Value.Contains(tag.Value)));

    public static IEnumerable<ValuedItem> WithTags(IEnumerable<ValuedItem> items, IReadOnlyDictionary<string, IReadOnlySet<string>> picked) =>
        picked.Count == 0 ? items : items.Where(item => Matches(item.Tags, picked));

    /// <summary>
    /// The game's facets for <paramref name="items"/> (already narrowed by everything but tags). Each value counts the items
    /// that would match if it were picked too, so counts in one facet follow the picks in the others. Facets with no values
    /// are left out; picked values always show.
    /// </summary>
    public static IReadOnlyList<FacetGroup> Facets(IReadOnlyCollection<ValuedItem> items, InventoryGame game,
        IReadOnlyDictionary<string, IReadOnlySet<string>> picked, ItemCatalog catalog)
    {
        var groups = new List<FacetGroup>();
        foreach (string category in FacetsOf(game))
        {
            var counts = items.Where(item => item.Game == game && Matches(item.Tags, picked, category))
                .SelectMany(item => item.Tags.Where(tag => tag.Category == category).Select(tag => tag.Value).Distinct(StringComparer.Ordinal))
                .GroupBy(value => value, StringComparer.Ordinal).ToDictionary(group => group.Key, group => group.Count(), StringComparer.Ordinal);
            var chosen = picked.GetValueOrDefault(category) ?? new HashSet<string>();
            foreach (string value in chosen)
                counts.TryAdd(value, 0);
            if (counts.Count == 0)
                continue;
            var values = counts.Select(pair => new FacetValue(pair.Key, catalog.TagLabel(game, category, pair.Key), pair.Value, chosen.Contains(pair.Key),
                    catalog.TagColor(game, category, pair.Key)))
                .OrderBy(value => Rank(category, value.Value)).ThenBy(value => value.Label, StringComparer.CurrentCultureIgnoreCase).ToArray();
            groups.Add(new FacetGroup(category, catalog.CategoryLabel(game, category), values));
        }
        return groups;
    }

    /// <summary>Rarities from common to rarest and exteriors from Factory New to Battle-Scarred; other values go by name.</summary>
    private static int Rank(string category, string value)
    {
        if (category == "Rarity")
        {
            string[] order = ["Common", "Uncommon", "Rare", "Mythical", "Legendary", "Ancient", "Immortal", "Arcana", "Contraband"];
            // Longest first, so "Uncommon" isn't read as "Common".
            foreach (var (word, rank) in order.Select((word, rank) => (word, rank)).OrderByDescending(pair => pair.word.Length))
                if (value.Contains(word, StringComparison.OrdinalIgnoreCase))
                    return rank;
            return order.Length;
        }
        if (category == "Exterior" && value.StartsWith("WearCategory", StringComparison.Ordinal) && int.TryParse(value["WearCategory".Length..], out int wear))
            return wear;
        return 0;
    }

    /// <summary>
    /// The tags worth showing on an item card, in facet order (hero, rarity, exterior…), skipping ones every item has
    /// (Standard quality, "Normal").
    /// </summary>
    public static IEnumerable<ItemTag> CardTags(InventoryGame game, IReadOnlyList<ItemTag> tags)
    {
        var facets = FacetsOf(game);
        string[] dull = ["unique", "normal"];
        return tags.Where(tag => facets.Contains(tag.Category) && !dull.Contains(tag.Value, StringComparer.OrdinalIgnoreCase))
            .OrderBy(tag => facets.ToList().IndexOf(tag.Category)).Take(4);
    }

    /// <summary>The Steam colour of an item's rarity, as "rrggbb", or null.</summary>
    public static string? RarityColor(InventoryGame game, IReadOnlyList<ItemTag> tags, ItemCatalog catalog) =>
        tags.FirstOrDefault(tag => tag.Category == "Rarity") is { } rarity ? catalog.TagColor(game, rarity.Category, rarity.Value) : null;
}
