using System.Collections.Concurrent;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Activity;
using MediatR;

namespace HappyMix.Bot.Services;

/// <summary>Clean-up, newcomers and one member's Discord state, for the dashboard's admin pages.</summary>
internal sealed partial class ServerAdministration(DiscordSocketClient discord, IActivityStore activity, ISender sender, NewcomerWatcher newcomers, TimeProvider clock,
    IConfiguration configuration, ILogger<ServerAdministration> logger) : IServerAdministration
{
    public async Task<ServerCensus> CensusAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild)
            return new([], [], false);
        var (users, complete) = await UsersAsync(guild, cancellationToken);
        return new(
            users.Where(user => !newcomers.IsTemporary(guildId, user.Id)).Select(user => new AdminMember(user.Id, user.JoinedAt, user.IsBot, Protected(guild, user))).ToArray(),
            guild.Channels.Where(Listed).Select(channel => new AdminChannel(channel.Id, channel.Name, Kind(channel),
                (channel as INestedChannel)?.CategoryId is { } parent ? guild.GetCategoryChannel(parent)?.Name : null, channel.CreatedAt,
                channel is SocketVoiceChannel voice ? voice.ConnectedUsers.Count : 0, Important(guild, channel.Id))).ToArray(), complete);
    }

    public async Task<IReadOnlyDictionary<ulong, DateTimeOffset>> LastMessagesAsync(ulong guildId, IReadOnlyCollection<ulong> channels, CancellationToken cancellationToken = default)
    {
        var result = new ConcurrentDictionary<ulong, DateTimeOffset>();
        var readable = channels.Take(IServerAdministration.CleanupLimit).Select(id => discord.GetGuild(guildId)?.GetChannel(id)).OfType<SocketTextChannel>()
            .Where(channel => channel is not SocketThreadChannel);
        await Parallel.ForEachAsync(readable, new ParallelOptions { MaxDegreeOfParallelism = 8, CancellationToken = cancellationToken }, async (channel, cancel) =>
        {
            try
            {
                var messages = await channel.GetMessagesAsync(1, options: new RequestOptions { CancelToken = cancel }).FlattenAsync();
                if (messages.FirstOrDefault() is { } last)
                    result[channel.Id] = last.Timestamp;
            }
            catch (Discord.Net.HttpException)
            {
                // No Read Message History here: the tracked activity is all there is.
            }
        });
        return result;
    }

    public async Task<CleanupResult> KickInactiveAsync(ulong guildId, ulong adminId, IReadOnlyCollection<ulong> members, int idleDays, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild)
            return new(0, members.Count);
        var idleBefore = clock.GetUtcNow().AddDays(-idleDays);
        var seen = (await sender.Send(new GetLastActiveQuery(guildId), cancellationToken)).Value;
        return await CleanAsync(guildId, adminId, "members", members, async id =>
        {
            IGuildUser? user = guild.GetUser(id) ?? await ((IGuild)guild).GetUserAsync(id, CacheMode.AllowDownload);
            if (user is null || user.IsBot || Protected(guild, user) || user.JoinedAt >= idleBefore || seen.GetValueOrDefault(id) >= idleBefore)
                return false;
            await user.KickAsync(Reason(guild, idleDays, adminId));
            return true;
        });
    }

    public async Task<CleanupResult> DeleteQuietChannelsAsync(ulong guildId, ulong adminId, IReadOnlyCollection<ulong> channels, int idleDays, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild)
            return new(0, channels.Count);
        var idleBefore = clock.GetUtcNow().AddDays(-idleDays);
        var seen = (await activity.ChannelsAsync(guildId, null, cancellationToken)).ToDictionary(total => total.Id, total => total.LastSeen);
        var newest = await LastMessagesAsync(guildId, channels, cancellationToken);
        var deleted = new List<ulong>();
        var result = await CleanAsync(guildId, adminId, "channels", channels, async id =>
        {
            if (guild.GetChannel(id) is not { } channel || !Listed(channel) || Important(guild, id) || channel.CreatedAt >= idleBefore
                || seen.GetValueOrDefault(id) >= idleBefore || (newest.TryGetValue(id, out var last) && last >= idleBefore)
                || channel is SocketVoiceChannel { ConnectedUsers.Count: > 0 })
                return false;
            await channel.DeleteAsync(new RequestOptions { AuditLogReason = Reason(guild, idleDays, adminId) });
            deleted.Add(id);
            return true;
        });
        await activity.ForgetChannelsAsync(guildId, deleted, cancellationToken);
        return result;
    }

    public Task<MemberOnDiscord> MemberAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        var user = discord.GetGuild(guildId)?.GetUser(userId);
        string?[] voice = user?.VoiceChannel is null ? [] :
        [
            user.IsSelfMuted ? "self-muted" : null, user.IsMuted ? "server-muted" : null, user.IsSelfDeafened ? "self-deafened" : null,
            user.IsDeafened ? "server-deafened" : null, user.IsStreaming ? "streaming" : null, user.IsVideoing ? "video" : null
        ];
        return Task.FromResult(new MemberOnDiscord(user?.Username, user?.JoinedAt, SnowflakeUtils.FromSnowflake(userId),
            user?.Roles.Where(role => !role.IsEveryone).OrderByDescending(role => role.Position)
                .Select(role => new DiscordRole(role.Name, role.Colors.PrimaryColor == Color.Default ? null : role.Colors.PrimaryColor.ToString())).ToArray() ?? [],
            user?.VoiceChannel?.Name, voice.OfType<string>().ToArray(), user?.Status.ToString() ?? "unknown",
            user?.Activities?.Select(shown => shown.Type == ActivityType.CustomStatus ? $"Custom: {(shown as CustomStatusGame)?.State}" : $"{shown.Type}: {shown.Name}").ToArray() ?? [],
            user?.IsPending ?? false, user?.PremiumSince, user?.TimedOutUntil > clock.GetUtcNow() ? user.TimedOutUntil : null, user?.GuildPermissions.Administrator ?? false));
    }

    public Task<NewcomerDesk> NewcomerDeskAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        bool on = NewcomerWatcher.Enabled(configuration);
        if (discord.GetGuild(guildId) is not { } guild)
            return Task.FromResult(new NewcomerDesk(on, false, false, [], new HashSet<ulong>()));
        var mine = guild.CurrentUser;
        return Task.FromResult(new NewcomerDesk(on, mine.GuildPermissions.KickMembers, mine.GuildPermissions.ManageGuild,
            guild.Channels.Where(channel => channel is INestedChannel and not SocketCategoryChannel and not SocketThreadChannel && mine.GetPermissions(channel).CreateInstantInvite)
                .OrderBy(channel => channel is SocketVoiceChannel ? 0 : 1).ThenBy(channel => channel.Position)
                .Select(channel => new InviteChannel(channel.Id, channel.Name, channel is SocketVoiceChannel)).ToArray(),
            guild.Users.Where(user => user.VoiceChannel is not null).Select(user => user.Id).ToHashSet()));
    }

    public async Task<NewcomerOutcome> DecideAsync(ulong guildId, ulong userId, ulong adminId, NewcomerDecision decision, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild)
            return NewcomerOutcome.Failed;
        return decision switch
        {
            NewcomerDecision.Regular => await newcomers.MarkRegularAsync(guildId, userId, adminId, cancellationToken) ? NewcomerOutcome.Kept : NewcomerOutcome.Stale,
            NewcomerDecision.Remove => await newcomers.RemoveNowAsync(guild, userId, cancellationToken) ? NewcomerOutcome.Removed : NewcomerOutcome.Failed,
            _ => await newcomers.MarkTemporaryAsync(guild, userId, adminId, cancellationToken) switch
            {
                TemporaryOutcome.Removed => NewcomerOutcome.Removed,
                TemporaryOutcome.WaitingForVoice => NewcomerOutcome.WaitingForVoice,
                TemporaryOutcome.Failed => NewcomerOutcome.Failed,
                _ => NewcomerOutcome.Stale
            }
        };
    }

    public async Task<(TemporaryInvite? Invite, string? Problem)> InviteGuestsAsync(ulong guildId, ulong adminId, ulong channelId, int uses, int hours,
        CancellationToken cancellationToken = default) => discord.GetGuild(guildId) is { } guild
            ? await newcomers.CreateInviteAsync(guild, channelId, adminId, uses, hours, cancellationToken) : (null, "Newcomers_InviteFailed");

    /// <summary>Every member with join date and permissions. Needs the Server Members Intent; without it only the cache is used.</summary>
    internal static async Task<(IReadOnlyList<IGuildUser> Users, bool Complete)> UsersAsync(SocketGuild guild, CancellationToken cancellationToken)
    {
        try
        {
            var users = await ((IGuild)guild).GetUsersAsync(CacheMode.AllowDownload, new RequestOptions { CancelToken = cancellationToken });
            return (users.ToArray(), true);
        }
        catch (Discord.Net.HttpException)
        {
            return (guild.Users.ToArray<IGuildUser>(), false);
        }
    }

    internal static bool Listed(SocketGuildChannel channel) => channel is (SocketVoiceChannel or SocketTextChannel or SocketForumChannel) and not SocketThreadChannel;

    internal static string Kind(SocketGuildChannel channel) => channel switch { SocketVoiceChannel => "voice", SocketForumChannel => "forum", _ => "text" };

    /// <summary>Channels the server relies on are kept out of clean-up.</summary>
    internal static bool Important(SocketGuild guild, ulong id) => id == guild.SystemChannel?.Id || id == guild.RulesChannel?.Id || id == guild.AFKChannel?.Id
        || id == guild.PublicUpdatesChannel?.Id || id == guild.WidgetChannel?.Id || id == guild.SafetyAlertsChannel?.Id;

    internal static bool Protected(SocketGuild guild, IGuildUser user) => user.Id == guild.OwnerId || user.GuildPermissions.Administrator;

    private static string Reason(SocketGuild guild, int idleDays, ulong adminId) =>
        $"Inactive for {idleDays} days · HappyMix dashboard, by {guild.GetUser(adminId)?.Username ?? adminId.ToString(System.Globalization.CultureInfo.InvariantCulture)}";

    private async Task<CleanupResult> CleanAsync(ulong guildId, ulong adminId, string what, IReadOnlyCollection<ulong> ids, Func<ulong, Task<bool>> remove)
    {
        int removed = 0, skipped = 0;
        foreach (ulong id in ids.Distinct().Take(IServerAdministration.CleanupLimit))
        {
            try
            {
                if (await remove(id))
                    removed++;
                else
                    skipped++;
            }
            catch (Discord.Net.HttpException)
            {
                skipped++;
            }
        }
        LogCleanup(logger, guildId, adminId, what, removed, skipped);
        return new(removed, skipped);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Activity cleanup in server {GuildId} by {AdminId}: removed {Removed} {What}, skipped {Skipped}")]
    private static partial void LogCleanup(ILogger logger, ulong guildId, ulong adminId, string what, int removed, int skipped);
}
