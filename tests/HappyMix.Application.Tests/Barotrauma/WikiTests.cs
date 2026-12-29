using HappyMix.Application.Barotrauma;
using HappyMix.Bot.Interactions;
using HappyMix.Bot.Services;

namespace HappyMix.Application.Tests.Barotrauma;

public sealed class WikiTests
{
    private static readonly WikiData Wiki = WikiDatabase.Data;

    [Fact]
    public void EveryLinkLeadsSomewhere()
    {
        var items = Wiki.Items.Select(one => one.Id).ToHashSet();
        var creatures = Wiki.Creatures.Select(one => one.Id).ToHashSet();
        var afflictions = Wiki.Afflictions.Select(one => one.Id).ToHashSet();
        var talents = Wiki.Talents.Select(one => one.Id).ToHashSet();
        Assert.Equal(6, Wiki.Jobs.Count);
        Assert.DoesNotContain(Wiki.Items.SelectMany(one => one.Made.SelectMany(recipe => recipe.From).Concat(one.Into)).SelectMany(part => part.Of), id => !items.Contains(id));
        Assert.DoesNotContain(Wiki.Creatures.SelectMany(one => one.Loot.Concat(one.Best)).Concat(Wiki.Afflictions.SelectMany(one => one.Cures)).Concat(Wiki.Talents.SelectMany(one => one.Recipes))
            .Concat(Wiki.Jobs.SelectMany(one => one.Gear)).Concat(Wiki.Ruins.Concat(Wiki.Garden).SelectMany(one => one.Items)).Concat(Wiki.Plants.SelectMany(one => one.Fruits.Select(fruit => fruit.Item).Prepend(one.Id))).Concat(Wiki.Items.SelectMany(one => one.Where?.Seeds ?? [])), id => !items.Contains(id));
        Assert.DoesNotContain(Wiki.Afflictions.SelectMany(one => one.From), id => !creatures.Contains(id));
        Assert.DoesNotContain(Wiki.Creatures.SelectMany(one => one.Gives), id => !afflictions.Contains(id));
        Assert.Equal(talents.Order(), Wiki.Jobs.SelectMany(job => job.Trees).SelectMany(tree => tree.Steps).SelectMany(step => step.Of).Distinct().Order());
        Assert.All(Wiki.Talents, talent => Assert.True(talent.Text is not null || talent.Recipes.Count > 0, talent.Id));
    }

    [Fact]
    public void EverythingHasNamesInThreeLanguages()
    {
        var names = Wiki.Items.Select(one => one.Name).Concat(Wiki.Talents.Select(one => one.Name)).Concat(Wiki.Afflictions.Select(one => one.Name)).Concat(Wiki.Creatures.Select(one => one.Name))
            .Concat(Wiki.Jobs.SelectMany(job => job.Trees).Select(tree => tree.Name)).Concat(Wiki.Talents.Select(one => one.Text).OfType<WikiText>())
            .Concat(Wiki.Afflictions.Select(one => one.Text)).Concat(Wiki.Creatures.Select(one => one.Text))
            .Concat(Wiki.Ruins.Concat(Wiki.Garden).SelectMany(one => one.Steps.Prepend(one.Name))).Concat(Wiki.Plants.Select(one => one.Text)).Concat(Advice.Select(one => one.Text)).ToArray();
        Assert.All(names, name => Assert.All(new[] { name.En, name.Uk, name.Ru }, text => Assert.False(string.IsNullOrWhiteSpace(text))));
        // Not a Russian letter in Ukrainian and the other way round.
        Assert.DoesNotContain(names, name => name.Uk.IndexOfAny(['ы', 'э', 'ъ', 'ё']) >= 0 || name.Ru.IndexOfAny(['і', 'ї', 'є', 'ґ']) >= 0);
        Assert.True(Wiki.Items.Count(one => one.Dlc) > 50);
    }

    [Fact]
    public void EveryPlantCanGrow()
    {
        Assert.True(Wiki.Plants.Count >= 15);
        Assert.All(Wiki.Plants, one =>
        {
            Assert.All(new[] { one.Water, one.Feed }, band => Assert.InRange(band.From, 0, (band.To ?? 100) - 1));
            Assert.True(one.Light.To is null || one.Light.To > one.Light.From, one.Id);
            Assert.InRange(one.First, 1, one.Full);
            Assert.True(one.PerHour > 0 && one.Drinks > 0 && one.FeedLasts > 1, one.Id);
            Assert.True(one.Salt is "good" or "bad" or "none", one.Id);
            Assert.Equal(100, one.Fruits.Sum(fruit => fruit.Best));
            Assert.Equal(100, one.Fruits.Sum(fruit => fruit.Worst));
        });
    }

    private static readonly string[] Languages = ["en", "uk", "ru"];

    private static IEnumerable<WikiAdvice> Advice => Wiki.Creatures.SelectMany(one => one.Advice).Concat(Wiki.Submarines.SelectMany(one => one.Advice));

    [Fact]
    public void EveryCreatureAndSubmarineHasAdvice()
    {
        Assert.All(Wiki.Creatures, one => Assert.Equal("meet", one.Advice[0].Kind));
        // The list of submarines shows it too.
        Assert.All(Wiki.Submarines, one => Assert.Equal("who", one.Advice[0].Kind));
        // Each heading once, and with a text of ours.
        Assert.All(Wiki.Creatures.Select(one => one.Advice).Concat(Wiki.Submarines.Select(one => one.Advice)), list => Assert.Equal(list.Count, list.Select(one => one.Kind).Distinct().Count()));
        Assert.All(Advice.Select(one => "App_Baro_WAdvice_" + one.Kind).Distinct(), key => Assert.All(Languages, language => Assert.NotEqual(key, NotificationText.Get(language, key))));
    }

    [Fact]
    public void ItemsSayWhereTheyComeFrom()
    {
        Assert.All(Wiki.Items, one => Assert.Equal(one.Sold, one.Where?.Stores.Count > 0));
        var bar = Wiki.Items.Single(one => one.Id == "physicorium").Where!;
        Assert.Equal(["research", "mine"], bar.Stores);
        Assert.Equal(35, bar.Level);
        Assert.Equal(["theaphoticplateau", "thegreatsea", "hydrothermalwastes"], bar.Ores.Select(one => one.Biome));
        Assert.All(bar.Ores, one => Assert.Equal(["cave", "abyss"], one.Places));
        Assert.Equal(["wreck", "ruins"], bar.Loot);
        // Every word of the game has a text of ours.
        var words = Wiki.Items.Select(one => one.Where).OfType<WikiWhere>().SelectMany(one => one.Stores.Select(store => "Store_" + store)
            .Concat(one.Loot.Select(place => "Loot_" + place)).Concat(one.Ores.SelectMany(ore => ore.Places.Select(place => "Place_" + place).Prepend("Biome_" + ore.Biome)))).Distinct();
        Assert.All(words, word => Assert.All(Languages, language => Assert.NotEqual("App_Baro_W" + word, NotificationText.Get(language, "App_Baro_W" + word))));
    }

    [Theory]
    [InlineData("steel bar", "item:steel")]
    [InlineData("сталевий злиток", "item:steel")]
    [InlineData("хаск", "creature:husk")]
    [InlineData("dugong", "submarine:dugong")]
    public void ThingsAreFoundInAnyLanguage(string text, string key) => Assert.Contains(WikiDatabase.Find(text), one => one.Key == key);

    [Theory]
    [InlineData("en")]
    [InlineData("uk")]
    [InlineData("ru")]
    public void EverythingFitsIntoADiscordMessage(string language)
    {
        foreach (var one in WikiDatabase.Find(""))
        {
            var embed = BarotraumaWiki.Embed(one.Key, language)!;
            Assert.Equal(one.Name.In(language), embed.Title);
            Assert.DoesNotContain("App_Baro", embed.Description + string.Concat(embed.Fields.Select(field => field.Name + field.Value)) + embed.Footer!.Value.Text, StringComparison.Ordinal);
            Assert.True(embed.Length <= 6000);
        }
        Assert.Null(BarotraumaWiki.Embed("no such thing", language));
    }
}
