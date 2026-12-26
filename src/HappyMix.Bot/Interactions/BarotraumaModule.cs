using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Barotrauma;
using HappyMix.Application.Guilds;
using HappyMix.Bot.Services;
using MediatR;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

/// <summary>Who plays what in Barotrauma, and the server's mods. Anyone can pick a job from the menu under the message.</summary>
[Group("barotrauma", "Your Barotrauma crew, its mods and a wiki.")]
[Discord.Interactions.RequireContext(ContextType.Guild)]
public sealed class BarotraumaModule(ISender sender, IConfiguration configuration, IOptions<CommunityDefaults> community) : InteractionModuleBase<SocketInteractionContext>
{
    internal const string Menu = "baro:job", NoJob = "none";
    private string Language => community.Value.LanguageCode;

    [SlashCommand("crew", "Show the Barotrauma crew and pick your job.")]
    public async Task CrewAsync()
    {
        await DeferAsync();
        var crew = await sender.Send(new GetCrewQuery(Context.Guild.Id, Context.User.Id));
        await FollowupAsync(embed: Embed(crew.Value, Language), components: Components(), allowedMentions: AllowedMentions.None);
    }

    [SlashCommand("mods", "Show the server's Barotrauma mods, with a list the game can load.")]
    public async Task ModsAsync()
    {
        await DeferAsync();
        var actor = new GroupActor(Context.Guild.Id, Context.User.Id, false);
        var page = (await sender.Send(new GetModsQuery(actor, null))).Value;
        var embed = ModsEmbed(page, Language);
        var buttons = new ComponentBuilder();
        if (page.Collection is { } collection)
            buttons.WithButton(NotificationText.Get(Language, "Baro_OpenCollection"), style: ButtonStyle.Link, url: Workshop(collection.Id));
        if (Page(configuration, Context.Guild.Id, "/mods") is { } address)
            buttons.WithButton(NotificationText.Get(Language, "Baro_OpenMods"), style: ButtonStyle.Link, url: address);
        if (page.Mods.Count == 0)
        {
            await FollowupAsync(embed: embed, components: buttons.Build());
            return;
        }
        var file = (await sender.Send(new GetModFileQuery(actor, null))).Value;
        using var content = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(file.Content));
        await FollowupWithFileAsync(content, file.Name, embed: embed, components: buttons.Build(), allowedMentions: AllowedMentions.None);
    }

    [SlashCommand("wiki", "Look something up in the Barotrauma wiki.")]
    public async Task WikiAsync([Summary("name", "An item, a talent, an illness, a creature or a submarine."), Autocomplete(typeof(BarotraumaWikiAutocomplete))] string name)
    {
        if (BarotraumaWiki.Embed(name, Language) is not { } embed)
        {
            await RespondAsync(NotificationText.Get(Language, "App_Baro_WNone"), ephemeral: true);
            return;
        }
        var buttons = new ComponentBuilder();
        if (Page(configuration, Context.Guild.Id, "/wiki") is { } address)
            buttons.WithButton(NotificationText.Get(Language, "Baro_OpenWiki"), style: ButtonStyle.Link, url: address);
        await RespondAsync(embed: embed, components: buttons.Build());
    }

    internal static string Workshop(string id) => "https://steamcommunity.com/sharedfiles/filedetails/?id=" + id;

    /// <summary>As many of the first ones as fit into a message.</summary>
    internal static Embed ModsEmbed(ModsPage page, string language)
    {
        var embed = new EmbedBuilder().WithColor(new Color(0x2F, 0x7F, 0x8C)).WithTitle(NotificationText.Get(language, "Baro_ModsTitle"));
        if (page.Mods.Count == 0)
            return embed.WithDescription(NotificationText.Get(language, "App_Baro_ModsEmpty")).Build();
        var lines = new System.Text.StringBuilder(NotificationText.Get(language, "Baro_ModsLead")).Append("\n\n");
        int shown = 0;
        foreach (var mod in page.Mods.Take(25))
        {
            string title = Format.Sanitize((mod.Title ?? mod.Id).Replace('[', '(').Replace(']', ')'));
            string line = $"{shown + 1}. [{title}]({Workshop(mod.Id)})" + (mod.Owners.Count > 0 ? $" · {mod.Owners.Count}/{page.People.Count}" : "") + "\n";
            if (lines.Length + line.Length > 3900)
                break;
            lines.Append(line);
            shown++;
        }
        if (page.Mods.Count > shown)
            lines.Append(NotificationText.Get(language, "Baro_ModsMore", page.Mods.Count - shown));
        string picture = page.Mods.FirstOrDefault(mod => mod.Picture is not null)?.Picture ?? "";
        return embed.WithDescription(lines.ToString()).WithThumbnailUrl(picture.Length > 0 ? picture : null).Build();
    }

    [ComponentInteraction(Menu, ignoreGroupNames: true)]
    public async Task PickAsync(string[] picked)
    {
        await DeferAsync();
        var mine = (await sender.Send(new GetCrewQuery(Context.Guild.Id, Context.User.Id))).Value.Mine;
        var set = await sender.Send(new SetMyJobsCommand(Context.Guild.Id, Context.User.Id, Picked(mine, picked.FirstOrDefault())));
        var crew = await sender.Send(new GetCrewQuery(Context.Guild.Id, Context.User.Id));
        await ((SocketMessageComponent)Context.Interaction).ModifyOriginalResponseAsync(message =>
        {
            message.Embed = Embed(crew.Value, Language);
            message.Components = Components();
        });
        if (set.IsFailure || set.Value == CrewRoleResult.Failed)
            await FollowupAsync(NotificationText.Get(Language, set.IsFailure ? set.Error.Description : "App_Baro_RoleFailed"), ephemeral: true);
    }

    /// <summary>The menu changes only the first job; those someone can stand in for stay.</summary>
    internal static IReadOnlyList<CrewJob> Picked(IReadOnlyList<CrewJob> mine, string? value) =>
        Enum.TryParse<CrewJob>(value, out var job) && Enum.IsDefined(job) ? [job, .. mine.Skip(1).Where(other => other != job).Take(CrewRules.MostJobs - 1)] : [];

    internal static Embed Embed(CrewPage crew, string language)
    {
        var embed = new EmbedBuilder().WithColor(new Color(0x2F, 0x7F, 0x8C)).WithTitle(NotificationText.Get(language, "Baro_CrewTitle"))
            .WithDescription(NotificationText.Get(language, "Baro_CrewLead"));
        foreach (var row in crew.Jobs)
        {
            string[] first = crew.People.Where(person => person.Jobs[0] == row.Job).Select(person => MentionUtils.MentionUser(person.UserId)).ToArray();
            string[] spare = crew.People.Where(person => person.Jobs.Skip(1).Contains(row.Job)).Select(person => MentionUtils.MentionUser(person.UserId)).ToArray();
            string value = first.Length > 0 ? Joined(first) : NotificationText.Get(language, "App_Baro_Nobody");
            if (spare.Length > 0)
                value += "\n-# " + NotificationText.Get(language, "Baro_CanStandIn", Joined(spare));
            embed.AddField(NotificationText.Get(language, "App_Baro_Job_" + CrewRules.Key(row.Job)), value, true);
        }
        return embed.Build();
    }

    /// <summary>Discord takes 1024 characters in a field, so a very big crew is counted instead.</summary>
    private static string Joined(string[] people) => string.Join(", ", people.Take(15)) + (people.Length > 15 ? $" +{people.Length - 15}" : "");

    private MessageComponent Components()
    {
        var menu = new SelectMenuBuilder().WithCustomId(Menu).WithPlaceholder(NotificationText.Get(Language, "Baro_PickMenu"));
        foreach (var job in CrewRules.Jobs)
            menu.AddOption(NotificationText.Get(Language, "App_Baro_Job_" + CrewRules.Key(job)), job.ToString(), NotificationText.Get(Language, "App_Baro_Duty_" + CrewRules.Key(job)));
        menu.AddOption(NotificationText.Get(Language, "Baro_NoJob"), NoJob);
        var components = new ComponentBuilder().WithSelectMenu(menu);
        if (Page(configuration, Context.Guild.Id, "") is { } page)
            components.WithButton(NotificationText.Get(Language, "Baro_Open"), style: ButtonStyle.Link, url: page);
        return components.Build();
    }

    /// <summary>The page on the dashboard, when there is one.</summary>
    internal static string? Page(IConfiguration configuration, ulong guildId, string tab) => configuration.GetValue<bool>("Dashboard:Enabled")
        && Uri.TryCreate(configuration["Dashboard:PublicUrl"], UriKind.Absolute, out var origin) && origin.Scheme == Uri.UriSchemeHttps
            ? new Uri(origin, $"/app/servers/{guildId}/games/barotrauma{tab}").AbsoluteUri : null;
}
