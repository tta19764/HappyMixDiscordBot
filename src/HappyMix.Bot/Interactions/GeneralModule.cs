using Discord;
using Discord.Interactions;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Bot.Interactions;

public sealed class GeneralModule(InteractionService interactions, IConfiguration configuration) : InteractionModuleBase<SocketInteractionContext>
{
    /// <summary>Shows a private guide to the commands this person can use.</summary>
    [SlashCommand("help", "Show how to use HappyMix.")]
    public async Task HelpAsync([Autocomplete<HelpTopicAutocomplete>, Summary(description: "A group of commands or one command; empty for all of them.")] string? topic = null)
    {
        string answer = CommandHelp.Answer(HelpTopicAutocomplete.Visible(interactions, Context.User), topic) ?? "No such command. Run /help to see them all.";
        string guide = "";
        if (Uri.TryCreate(configuration["Dashboard:PublicUrl"], UriKind.Absolute, out var origin) && origin.Scheme == "https")
            guide = $"\n[HappyMix feature guide]({new Uri(origin, "/info")})";
        await RespondAsync(answer + guide, ephemeral: true, allowedMentions: AllowedMentions.None);
    }
}

public sealed class HelpTopicAutocomplete : AutocompleteHandler
{
    /// <summary>The commands without those only administrators can use, unless this is one.</summary>
    internal static CommandGuide[] Visible(InteractionService interactions, IUser user) => CommandHelp.Read(interactions)
        .Where(command => !command.Administrator || user is IGuildUser { GuildPermissions.Administrator: true }).ToArray();

    public override Task<AutocompletionResult> GenerateSuggestionsAsync(IInteractionContext context,
        IAutocompleteInteraction autocompleteInteraction, IParameterInfo parameter, IServiceProvider services) =>
        Task.FromResult(DateSuggestions.Result(Topics(Visible(services.GetRequiredService<InteractionService>(), context.User),
            DateSuggestions.Typed(autocompleteInteraction).TrimStart('/')).Select(topic => (Label: topic == CommandHelp.General ? topic : "/" + topic, Value: topic))));

    /// <summary>The groups first, then single commands.</summary>
    internal static IEnumerable<string> Topics(IReadOnlyCollection<CommandGuide> catalog, string typed) =>
        catalog.Select(command => command.Group).Distinct().Concat(catalog.Select(command => command.Path))
            .Where(topic => topic.Contains(typed, StringComparison.OrdinalIgnoreCase));
}
