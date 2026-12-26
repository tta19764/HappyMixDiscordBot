using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Barotrauma;
using HappyMix.Bot.Services;
using MediatR;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

/// <summary>Who plays what in Barotrauma. Anyone can pick a job from the menu under the message.</summary>
[Group("barotrauma", "Your Barotrauma crew.")]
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
