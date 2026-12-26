using System.Globalization;
using Discord;
using Discord.Interactions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Barotrauma;
using HappyMix.Bot.Services;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

/// <summary>Everything in the Barotrauma wiki with the typed text in its name.</summary>
public sealed class BarotraumaWikiAutocomplete : AutocompleteHandler
{
    public override Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context, IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services)
    {
        string language = services.GetRequiredService<IOptions<CommunityDefaults>>().Value.LanguageCode;
        return Task.FromResult(DateSuggestions.Result(WikiDatabase.Find(DateSuggestions.Typed(autocompleteInteraction)).Take(25).Select(one => (one.Name.In(language), one.Key))));
    }
}

/// <summary>One thing of the wiki as a message.</summary>
internal static class BarotraumaWiki
{
    /// <param name="wanted">A key from the suggestions, or what someone typed.</param>
    /// <returns>Null when there is nothing like it.</returns>
    public static Embed? Embed(string wanted, string language)
    {
        var wiki = WikiDatabase.Data;
        string key = wanted.Contains(':', StringComparison.Ordinal) ? wanted : WikiDatabase.Find(wanted).FirstOrDefault()?.Key ?? "";
        string id = key[(key.IndexOf(':', StringComparison.Ordinal) + 1)..];
        string T(string text, params object[] values) => NotificationText.Get(language, "App_Baro_W" + text, values);
        string Items(IEnumerable<string> ids) => Few(ids.Select(one => wiki.Items.FirstOrDefault(item => item.Id == one)?.Name.In(language)));
        string Parts(IEnumerable<WikiPart> parts) => string.Join("\n", parts.Take(12).Select(part => $"{part.Count} × {string.Join(" / ", part.Of.Take(3).Select(one => wiki.Items.First(item => item.Id == one).Name.In(language)))}"));
        var embed = new EmbedBuilder().WithColor(new Color(0x2F, 0x7F, 0x8C)).WithFooter(T("Source", wiki.Game, wiki.Dlc));
        void Field(string name, string value)
        {
            if (value.Length > 0)
                embed.AddField(T(name), value.Length > 1000 ? value[..1000] + "…" : value, true);
        }

        if (key.StartsWith("item:", StringComparison.Ordinal) && wiki.Items.FirstOrDefault(one => one.Id == id) is { } item)
        {
            embed.WithTitle(item.Name.In(language)).WithDescription(string.Join(" · ", new[]
            {
                T("Kind_" + item.Kind), item.Price is { } price && item.Sold ? T("Price", Number(price, language)) : T("NotSold"), item.Dlc ? T("Dlc") : ""
            }.Where(text => text.Length > 0)));
            foreach (var recipe in item.Made.Where(recipe => recipe.From.Count > 0).Take(3))
                embed.AddField($"{T("Made")} · {T("At_" + recipe.At)}", Parts(recipe.From) + (recipe.Skills.Count > 0 ? "\n-# " + string.Join(", ", recipe.Skills.Select(need => $"{T("Skill_" + need.Skill)} {need.Level}")) : ""), true);
            Field("Into", Parts(item.Into));
            Field("Cures", Few(wiki.Afflictions.Where(one => one.Cures.Contains(id)).Select(one => one.Name.In(language))));
            Field("UsedIn", Items(wiki.Items.Where(one => one.Made.Any(recipe => recipe.From.Any(part => part.Of.Contains(id)))).Select(one => one.Id)));
            Field("Drops", Few(wiki.Creatures.Where(one => one.Loot.Contains(id)).Select(one => one.Name.In(language))));
        }
        else if (key.StartsWith("affliction:", StringComparison.Ordinal) && wiki.Afflictions.FirstOrDefault(one => one.Id == id) is { } affliction)
        {
            embed.WithTitle(affliction.Name.In(language)).WithDescription(affliction.Text.In(language));
            Field("Treat", affliction.Cures.Count > 0 ? Items(affliction.Cures) : T("NoCure"));
            Field("From", Few(wiki.Creatures.Where(one => affliction.From.Contains(one.Id)).Select(one => one.Name.In(language))));
        }
        else if (key.StartsWith("creature:", StringComparison.Ordinal) && wiki.Creatures.FirstOrDefault(one => one.Id == id) is { } creature)
        {
            embed.WithTitle(creature.Name.In(language)).WithDescription(creature.Text.In(language));
            Field("Health", Number(creature.Health, language));
            Field("Enter", T(creature.Enters ? "Yes" : "No"));
            Field("Gives", Few(wiki.Afflictions.Where(one => creature.Gives.Contains(one.Id)).Select(one => one.Name.In(language))));
            Field("Loot", Items(creature.Loot));
        }
        else if (key.StartsWith("talent:", StringComparison.Ordinal) && wiki.Talents.FirstOrDefault(one => one.Id == id) is { } talent)
        {
            var place = wiki.Jobs.SelectMany(job => job.Trees.Select(tree => (job, tree))).First(one => one.tree.Steps.Any(step => step.Of.Contains(id)));
            embed.WithTitle(talent.Name.In(language)).WithDescription($"-# {T("Job_" + place.job.Id)} · {place.tree.Name.In(language)}\n{talent.Text?.In(language)}");
            Field("Unlocks", Items(talent.Recipes));
        }
        else if (key.StartsWith("submarine:", StringComparison.Ordinal) && wiki.Submarines.FirstOrDefault(one => one.Id == id) is { } submarine)
        {
            embed.WithTitle(submarine.Name).WithDescription($"{T("Sub_" + submarine.Kind)} · {T("Tier", submarine.Tier)}");
            Field("Cost", T("Price", Number(submarine.Price, language)));
            Field("Crew", $"{submarine.CrewFrom}–{submarine.CrewTo}");
            Field("Size", T("Meters", submarine.Length, submarine.Height));
            Field("Guns", Number(submarine.Guns, language));
            Field("Cargo", Number(submarine.Cargo, language));
        }
        else
            return null;
        return embed.Build();
    }

    private static string Number(double value, string language) => value.ToString("N0", CultureInfo.GetCultureInfo(language));

    private static string Few(IEnumerable<string?> names)
    {
        string[] all = names.OfType<string>().ToArray();
        return string.Join(", ", all.Take(15)) + (all.Length > 15 ? $" +{all.Length - 15}" : "");
    }
}
