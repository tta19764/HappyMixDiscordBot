using HappyMix.Application.Barotrauma;
using HappyMix.Bot.Interactions;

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
        Assert.DoesNotContain(Wiki.Creatures.SelectMany(one => one.Loot).Concat(Wiki.Afflictions.SelectMany(one => one.Cures)).Concat(Wiki.Talents.SelectMany(one => one.Recipes))
            .Concat(Wiki.Jobs.SelectMany(one => one.Gear)), id => !items.Contains(id));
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
            .Concat(Wiki.Afflictions.Select(one => one.Text)).Concat(Wiki.Creatures.Select(one => one.Text)).ToArray();
        Assert.All(names, name => Assert.All(new[] { name.En, name.Uk, name.Ru }, text => Assert.False(string.IsNullOrWhiteSpace(text))));
        // Not a Russian letter in Ukrainian and the other way round.
        Assert.DoesNotContain(names, name => name.Uk.IndexOfAny(['ы', 'э', 'ъ', 'ё']) >= 0 || name.Ru.IndexOfAny(['і', 'ї', 'є', 'ґ']) >= 0);
        Assert.True(Wiki.Items.Count(one => one.Dlc) > 50);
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
