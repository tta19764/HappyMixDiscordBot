using Discord;
using Discord.Interactions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Guilds;
using MediatR;
using HappyMix.Bot.Configuration;
using HappyMix.Domain.Esports;
using HappyMix.Infrastructure.PandaScore;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Interactions;

[Group("settings", "Manage settings for this server.")]
[RequireContext(ContextType.Guild)]
[RequireUserPermission(GuildPermission.Administrator)]
[DefaultMemberPermissions(GuildPermission.Administrator)]
public sealed class GuildSettingsModule(ISender sender, IOptions<PandaScoreOptions> pandaScore,
    IOptions<DiscordOptions> discord, IOptions<CommunityDefaults> community)
    : InteractionModuleBase<SocketInteractionContext>
{
    [SlashCommand("show", "Show saved server settings.")]
    public async Task ShowAsync()
    {
        var settings = (await sender.Send(new GetGuildSettingsQuery(Context.Guild.Id))).Value;
        var preferences = settings?.Preferences ?? GuildEsportsPreferences.Default;
        string channel = settings is { ChannelId: > 0 } ? $"<#{settings.ChannelId}>" : "Deployment default";
        string organizers = preferences.OrganizerRoleIds is { Length: > 0 } roles
            ? string.Join(", ", roles.Take(20).Select(role => $"<@&{role}>")) +
                (roles.Length > 20 ? $" (+{roles.Length - 20} more)" : "") : "None";
        await RespondAsync($"""
            Default esports channel: {channel}
            CS2 channel: {FormatChannel(preferences.CounterStrikeChannelId)} · language {Services.NotificationText.LanguageName(preferences.LanguageFor(Esport.CounterStrike2, community.Value))}
            Dota 2 channel: {FormatChannel(preferences.Dota2ChannelId)} · language {Services.NotificationText.LanguageName(preferences.LanguageFor(Esport.Dota2, community.Value))}
            CS2 stream discovery: {(preferences.DiscoveryFor(Esport.CounterStrike2, community.Value).Enabled ? "on" : "off")} · Dota 2 stream discovery: {(preferences.DiscoveryFor(Esport.Dota2, community.Value).Enabled ? "on" : "off")}
            Time zone: {settings?.TimeZoneId ?? pandaScore.Value.TimeZoneId}
            CS2 teams: {FormatTeams(preferences.CounterStrikeTeamIds, GetCatalog(preferences, Esport.CounterStrike2))}
            Dota 2 teams: {FormatTeams(preferences.Dota2TeamIds, GetCatalog(preferences, Esport.Dota2))}
            Notifications: {preferences.Notifications}
            Match starts: {preferences.MatchStarts}
            Reminder: {preferences.ReminderMinutes} minutes before start
            Organizer roles: {organizers}
            CS2 reminder ping: {FormatRole(preferences.CounterStrikePingRoleId)}
            Dota 2 reminder ping: {FormatRole(preferences.Dota2PingRoleId)}
            CS2 Twitch: {FormatTwitchChannels(preferences.CounterStrikeTwitchChannels ?? discord.Value.CounterStrikeTwitchChannels)}
            Dota 2 Twitch: {FormatTwitchChannels(preferences.Dota2TwitchChannels ?? discord.Value.Dota2TwitchChannels)}
            """, ephemeral: true, allowedMentions: AllowedMentions.None);
    }

    [SlashCommand("channel", "Set the default channel or a channel for one game.")]
    public async Task ChannelAsync(
        [Summary(description: "Text channel. Omit it with a game to restore the default."), ChannelTypes(ChannelType.Text)] ITextChannel? channel = null,
        [Summary(description: "Game to configure. Omit it to change the default channel.")] Esport? game = null)
    {
        if (channel is null && game is null)
        {
            await RespondAsync("Choose a channel to set the default, or choose a game to clear its override.", ephemeral: true);
            return;
        }

        await SaveChannelAsync(channel, game);
    }

    [SlashCommand("notifications", "Choose which esports messages the bot posts.")]
    public Task NotificationsAsync(
        [Summary(description: "The schedule of the day's matches")] bool schedule,
        [Summary(description: "Reminders before a match")] bool reminders,
        [Summary(description: "The result of each map or game")] bool maps,
        [Summary(description: "The result of each match")] bool results,
        [Summary("match-starts", "A message when a match starts")] bool matchStarts = true)
    {
        var enabled = EsportsNotifications.None;
        if (schedule) enabled |= EsportsNotifications.Schedule;
        if (reminders) enabled |= EsportsNotifications.Reminders;
        if (maps) enabled |= EsportsNotifications.Maps;
        if (results) enabled |= EsportsNotifications.Results;
        return SavePreferencesAsync(preferences => preferences with { Notifications = enabled, MatchStarts = matchStarts },
            $"Enabled esports notifications: {enabled}. Match starts: {matchStarts}.");
    }

    private static string FormatTwitchChannels(string[] channels) =>
        channels.Length == 0 ? "None" : string.Join(", ", channels.Take(5)) +
            (channels.Length > 5 ? $" (+{channels.Length - 5} more)" : "");

    private async Task SaveChannelAsync(ITextChannel? channel, Esport? game)
    {
        if (channel is not null && (channel.GuildId != Context.Guild.Id || channel.GetChannelType() != ChannelType.Text))
        {
            await RespondAsync("Choose a text channel in this server.", ephemeral: true);
            return;
        }

        if (channel is not null)
        {
            var permissions = Context.Guild.CurrentUser.GetPermissions(channel);
            if (!permissions.ViewChannel || !permissions.SendMessages || !permissions.EmbedLinks)
            {
                await RespondAsync("The bot needs View Channel, Send Messages, and Embed Links in that channel.",
                    ephemeral: true);
                return;
            }
        }

        if (game is { } discipline)
        {
            await SavePreferencesAsync(preferences => discipline == Esport.CounterStrike2
                ? preferences with { CounterStrikeChannelId = channel?.Id }
                : preferences with { Dota2ChannelId = channel?.Id },
                $"Saved {discipline.DisplayName()} channel: {FormatChannel(channel?.Id)}.");
            return;
        }

        await SaveAsync(settings => settings with { ChannelId = channel?.Id ?? settings.ChannelId }, "Saved. Use /settings show to review the current settings.");
    }

    private Task SavePreferencesAsync(Func<GuildEsportsPreferences, GuildEsportsPreferences> update, string response) =>
        SaveAsync(settings => settings with { Preferences = update(settings.Preferences ?? GuildEsportsPreferences.Default) },
            response);

    private async Task SaveAsync(Func<GuildSettings, GuildSettings> update, string response)
    {
        await DeferAsync(ephemeral: true);
        await sender.Send(new UpdateGuildSettingsCommand(Context.Guild.Id, pandaScore.Value.TimeZoneId, update));
        await ModifyOriginalResponseAsync(message =>
        {
            message.Content = response;
            message.AllowedMentions = AllowedMentions.None;
        });
    }

    private static string FormatRole(ulong? roleId) => roleId is { } id ? $"<@&{id}>" : "None";
    private static string FormatChannel(ulong? channelId) => channelId is { } id ? $"<#{id}>" : "Uses default";

    private Dictionary<string, long> GetCatalog(GuildEsportsPreferences preferences, Esport game)
    {
        var aliases = game == Esport.CounterStrike2
            ? preferences.CounterStrikeTeamAliases ?? pandaScore.Value.CounterStrikeTeamAliases
            : preferences.Dota2TeamAliases ?? pandaScore.Value.Dota2TeamAliases;
        return new Dictionary<string, long>(aliases, StringComparer.OrdinalIgnoreCase);
    }

    private static string FormatTeams(long[]? ids, Dictionary<string, long> catalog) => ids switch
    {
        null => "Default team list",
        [] => "None",
        _ => string.Join(", ", ids.Select(id => catalog.FirstOrDefault(pair => pair.Value == id).Key
            ?? id.ToString(System.Globalization.CultureInfo.InvariantCulture)))
    };
}
