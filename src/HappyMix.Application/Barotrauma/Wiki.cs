using System.Text.Json;

namespace HappyMix.Application.Barotrauma;

/// <summary>The same in the three languages. English and Russian names are the game's own, Ukrainian ones are ours.</summary>
public sealed record WikiText(string En, string Uk, string Ru)
{
    public string In(string language) => language switch { "uk" => Uk, "ru" => Ru, _ => En };

    internal bool Says(string text) => new[] { En, Uk, Ru }.Any(name => name.Contains(text, StringComparison.OrdinalIgnoreCase));
}

public sealed record WikiSkill(string Skill, int From, int To, bool Main);

/// <param name="Pick">How many of them can be taken before the next step opens.</param>
public sealed record WikiStep(int Pick, IReadOnlyList<string> Of);

public sealed record WikiTree(string Id, WikiText Name, IReadOnlyList<WikiStep> Steps);

public sealed record WikiJob(string Id, IReadOnlyList<WikiSkill> Skills, IReadOnlyList<string> Gear, IReadOnlyList<WikiTree> Trees);

/// <param name="Text">Null when all it does is teach the recipes.</param>
/// <param name="Recipes">Items it teaches to make.</param>
public sealed record WikiTalent(string Id, WikiText Name, WikiText? Text, IReadOnlyList<string> Recipes);

/// <param name="Of">Any one of these.</param>
public sealed record WikiPart(IReadOnlyList<string> Of, int Count);

public sealed record WikiNeed(string Skill, int Level);

/// <param name="At">The machine it is made at.</param>
/// <param name="Learned">Someone has to know the recipe first.</param>
public sealed record WikiRecipe(string At, double Time, int Count, bool Learned, IReadOnlyList<WikiNeed> Skills, IReadOnlyList<WikiPart> From);

/// <param name="Places">"wall", "cave" or "abyss".</param>
public sealed record WikiOre(string Biome, IReadOnlyList<string> Places);

/// <summary>Where it comes from, apart from making it, taking things apart and creatures.</summary>
/// <param name="Level">The difficulty in percent from which shops have it.</param>
/// <param name="Trust">Every shop asks for the reputation of its faction.</param>
/// <param name="Plant">What grows outside is a plant, not an ore.</param>
/// <param name="Loot">Whose cabinets and chests it lies in.</param>
/// <param name="Seeds">Items it is grown from; plants grow from themselves.</param>
public sealed record WikiWhere(IReadOnlyList<string> Stores, int? Level, bool Trust, bool Plant, IReadOnlyList<WikiOre> Ores, IReadOnlyList<string> Loot, IReadOnlyList<string> Seeds);

/// <param name="Into">What a deconstructor makes of it.</param>
/// <param name="Lottery">Only some of <paramref name="Into"/>, by chance.</param>
/// <param name="Where">Null when none of it is known.</param>
public sealed record WikiItem(string Id, WikiText Name, string Kind, bool Dlc, int? Price, bool Sold, IReadOnlyList<WikiRecipe> Made, IReadOnlyList<WikiPart> Into, bool Lottery, WikiWhere? Where);

/// <param name="Cures">Items that help, the best first.</param>
/// <param name="From">Creatures that cause it.</param>
public sealed record WikiAffliction(string Id, WikiText Name, WikiText Text, bool Dlc, IReadOnlyList<string> Cures, IReadOnlyList<string> From);

/// <summary>A piece of advice of our own.</summary>
/// <param name="Kind">Its heading: meet, guns, inside, diver, hurt, avoid or care for creatures, who, good, bad, first, tips or versus for submarines.</param>
public sealed record WikiAdvice(string Kind, WikiText Text);

/// <param name="Hull">The strongest hit on a wall.</param>
/// <param name="Enters">Whether it gets inside a submarine.</param>
/// <param name="Best">Items that work well against it.</param>
public sealed record WikiCreature(string Id, WikiText Name, WikiText Text, bool Dlc, double Health, double Hull, bool Enters, IReadOnlyList<string> Gives, IReadOnlyList<string> Loot,
    IReadOnlyList<WikiAdvice> Advice, IReadOnlyList<string> Best);

public sealed record WikiSubmarine(string Id, string Name, bool Dlc, string Kind, int Tier, int Price, int CrewFrom, int CrewTo, int Cargo, int Length, int Height, int Guns,
    IReadOnlyList<WikiAdvice> Advice);

/// <summary>The limits a plant lives in. Percent for water and fertilizer, the game's own number for light.</summary>
/// <param name="To">Null when there can't be too much.</param>
public sealed record WikiBand(int From, int? To);

/// <param name="Worst">Its share, in percent, on a plant that is almost dead.</param>
/// <param name="Best">Its share on a healthy plant.</param>
public sealed record WikiFruit(string Item, int Worst, int Best);

/// <summary>What grows in a planter box; times are in minutes and count a full-grown plant.</summary>
/// <param name="Id">The item one plants.</param>
/// <param name="Large">A small box has no room for it.</param>
/// <param name="Salt">"good", "bad" or "none".</param>
/// <param name="First">When the first fruit can come.</param>
/// <param name="Drinks">Percent of the box in a second.</param>
/// <param name="WaterLasts">From the most water it stands to the least.</param>
/// <param name="Breathes">For how many people it makes enough air.</param>
public sealed record WikiPlant(string Id, WikiText Text, bool Large, WikiBand Water, WikiBand Feed, WikiBand Light, string Salt, int First, int Full, double PerHour, double Drinks, double WaterLasts, double FeedLasts,
    int Breathes, IReadOnlyList<WikiFruit> Fruits);

/// <summary>A part of the guide to alien ruins or of the one to the garden.</summary>
/// <param name="Items">What it takes.</param>
public sealed record WikiChapter(string Id, WikiText Name, IReadOnlyList<string> Items, IReadOnlyList<WikiText> Steps);

/// <param name="Game">The game's version the facts are from.</param>
/// <param name="Dlc">The version of the Home &amp; Harbor expansion.</param>
public sealed record WikiData(string Game, string Dlc, IReadOnlyList<WikiJob> Jobs, IReadOnlyList<WikiTalent> Talents, IReadOnlyList<WikiItem> Items, IReadOnlyList<WikiAffliction> Afflictions,
    IReadOnlyList<WikiCreature> Creatures, IReadOnlyList<WikiSubmarine> Submarines, IReadOnlyList<WikiChapter> Ruins,
    IReadOnlyList<WikiPlant> Plants, IReadOnlyList<WikiChapter> Garden);

/// <summary>One thing of the wiki by its key, like "item:steel".</summary>
public sealed record WikiEntry(string Key, WikiText Name);

/// <summary>The Barotrauma wiki, read once from wiki.json, which tools/baro-wiki.mjs makes from an installed game.</summary>
public static class WikiDatabase
{
    private static readonly Lazy<WikiData> Read = new(() =>
    {
        using var file = typeof(WikiDatabase).Assembly.GetManifestResourceStream("HappyMix.Barotrauma.wiki.json")!;
        return JsonSerializer.Deserialize<WikiData>(file, JsonSerializerOptions.Web)!;
    });

    public static WikiData Data => Read.Value;

    private static readonly Lazy<IReadOnlyList<WikiEntry>> Everything = new(() =>
    [
        .. Data.Afflictions.Select(one => new WikiEntry("affliction:" + one.Id, one.Name)), .. Data.Creatures.Select(one => new WikiEntry("creature:" + one.Id, one.Name)),
        .. Data.Submarines.Select(one => new WikiEntry("submarine:" + one.Id, new WikiText(one.Name, one.Name, one.Name))),
        .. Data.Items.Select(one => new WikiEntry("item:" + one.Id, one.Name)), .. Data.Talents.Select(one => new WikiEntry("talent:" + one.Id, one.Name))
    ]);

    /// <summary>What has the text in its name, in any language; names that begin with it come first.</summary>
    public static IEnumerable<WikiEntry> Find(string text) => Everything.Value.Where(one => one.Name.Says(text.Trim()))
        .OrderBy(one => new[] { one.Name.En, one.Name.Uk, one.Name.Ru }.Any(name => name.StartsWith(text.Trim(), StringComparison.OrdinalIgnoreCase)) ? 0 : 1);
}
