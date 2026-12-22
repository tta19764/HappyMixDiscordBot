using System.Collections.Concurrent;
using Discord;
using Discord.WebSocket;
using HappyMix.Api;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Bot.Services;
using HappyMix.Infrastructure.PandaScore;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Options;

namespace HappyMix.Bot.Web;

/// <summary>Gives the API the dashboard's texts and the bot's default time zone.</summary>
internal sealed class DashboardApiHost(IStringLocalizer<DashboardResources> text, IOptions<PandaScoreOptions> options) : IApiHost
{
    public string DefaultTimeZone => options.Value.TimeZoneId;

    public string Translate(string messageOrKey, params object[] arguments) => text.Message(messageOrKey, arguments).Value;
}

/// <summary>Answers the API's questions about Discord from the live connection.</summary>
internal sealed class DashboardDiscord(DiscordSocketClient discord, IMemberDirectory directory, NewcomerWatcher newcomers, OutplayedClipWatcher clips,
    PollMessages polls, TimeProvider clock) : IDashboardDiscord
{
    /// <summary>One page asks for many blocks at once: they share one answer from Discord.</summary>
    private static readonly TimeSpan MemberLifetime = TimeSpan.FromSeconds(15);
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), (DateTimeOffset Until, Lazy<Task<IGuildUser?>> Member)> members = new();

    public async Task<IReadOnlyList<DashboardMember>> ListServersAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        var found = await Task.WhenAll(discord.Guilds.Select(guild => FindMemberAsync(guild.Id, userId, false, cancellationToken)));
        return found.OfType<DashboardMember>().OrderBy(member => member.Server.Name, StringComparer.CurrentCultureIgnoreCase).ToArray();
    }

    public async Task<DashboardMember?> FindMemberAsync(ulong guildId, ulong userId, bool fresh = false, CancellationToken cancellationToken = default)
    {
        if (await MemberAsync(guildId, userId, fresh, cancellationToken) is not { } member || discord.GetGuild(guildId) is not { } guild)
            return null;
        var permissions = member.GuildPermissions;
        return new DashboardMember(new DashboardServerInfo(guild.Id, guild.Name, guild.IconUrl, guild.MemberCount), userId, permissions.Administrator,
            permissions.ManageGuild || permissions.Administrator);
    }

    public async Task<IReadOnlyDictionary<ulong, DashboardPerson>> PeopleAsync(ulong guildId, CancellationToken cancellationToken = default) =>
        (await directory.GetMembersAsync(guildId, cancellationToken)).Members.ToDictionary(entry => entry.Key, entry => new DashboardPerson(entry.Key,
            entry.Value.DisplayName, entry.Value.AvatarUrl, entry.Value.InServer, entry.Value.IsBot));

    public async Task<IReadOnlyCollection<ulong>> RankedPeopleAsync(ulong guildId, CancellationToken cancellationToken = default) =>
        (await directory.GetMembersAsync(guildId, cancellationToken)).Members.Values
            .Where(member => member is { InServer: true, IsBot: false } && !newcomers.IsTemporary(guildId, member.Id)).Select(member => member.Id).ToArray();

    public async Task<IReadOnlyList<VoiceRoom>> VoiceRoomsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild || await MemberAsync(guildId, viewerId, false, cancellationToken) is not { } viewer)
            return [];
        return guild.VoiceChannels.Where(channel => viewer.GetPermissions(channel).ViewChannel).OrderBy(channel => channel.Category?.Position ?? -1)
            .ThenBy(channel => channel.Position).Select(channel => new VoiceRoom(channel.Id, channel.Name,
                channel.ConnectedUsers.Where(user => !user.IsBot).Select(user => user.Id).ToArray())).Where(room => room.Members.Count > 0).ToArray();
    }

    public async Task<IReadOnlyCollection<ulong>?> ClipChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default) =>
        await MemberAsync(guildId, viewerId, false, cancellationToken) is not { } viewer ? []
            : viewer.GuildPermissions.Administrator ? null : clips.VisibleChannels(guildId, viewer);

    public async Task<IReadOnlyList<TextChannel>> VoteChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild || await MemberAsync(guildId, viewerId, false, cancellationToken) is not { } viewer)
            return [];
        return guild.TextChannels.Where(channel => channel.GetChannelType() == ChannelType.Text && viewer.GetPermissions(channel).ViewChannel
                && guild.CurrentUser.GetPermissions(channel) is { ViewChannel: true, SendMessages: true, EmbedLinks: true })
            .OrderBy(channel => channel.Position).Select(channel => new TextChannel(channel.Id, channel.Name)).ToArray();
    }

    public async Task<TextChannel?> GroupVoteChannelAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default) =>
        await polls.GroupChannelAsync(guildId, groupId) is { } id && discord.GetGuild(guildId)?.GetTextChannel(id) is { } channel
            ? new TextChannel(channel.Id, channel.Name) : null;

    public async Task RefreshPollMessageAsync(ulong guildId, Guid pollId, CancellationToken cancellationToken = default)
    {
        try
        {
            await polls.SyncAsync(pollId, guildId, cancellationToken);
        }
        catch (Exception error) when (error is Discord.Net.HttpException or TimeoutException or InvalidOperationException)
        {
            // The catch-up job retries posting; the vote itself is saved.
        }
    }

    private async Task<IGuildUser?> MemberAsync(ulong guildId, ulong userId, bool fresh, CancellationToken cancellationToken)
    {
        if (discord.GetGuild(guildId) is null)
            return null;
        var now = clock.GetUtcNow();
        var key = (guildId, userId);
        if (fresh || !members.TryGetValue(key, out var entry) || entry.Until <= now)
        {
            foreach (var old in members.Where(item => item.Value.Until <= now))
                members.TryRemove(old);
            var load = (now + MemberLifetime, new Lazy<Task<IGuildUser?>>(() => LoadAsync(guildId, userId)));
            entry = fresh ? members[key] = load : members.GetOrAdd(key, load);
        }
        try
        {
            return await entry.Member.Value.WaitAsync(cancellationToken);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            // A failed request to Discord isn't an answer: the next request asks again.
            members.TryRemove(new(key, entry));
            throw;
        }
    }

    private async Task<IGuildUser?> LoadAsync(ulong guildId, ulong userId)
    {
        try
        {
            var guild = await discord.Rest.GetGuildAsync(guildId);
            return guild is null ? null : await guild.GetUserAsync(userId);
        }
        catch (Discord.Net.HttpException error) when (error.DiscordCode == DiscordErrorCode.UnknownMember)
        {
            return null;
        }
    }
}
