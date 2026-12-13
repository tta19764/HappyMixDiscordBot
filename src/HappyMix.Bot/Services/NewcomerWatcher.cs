using System.Collections.Concurrent;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Notifications;

namespace HappyMix.Bot.Services;

/// <summary>What happened when an administrator marked a member temporary.</summary>
public enum TemporaryOutcome
{
    Removed,
    WaitingForVoice,
    Failed,
    NotPending
}

/// <summary>
/// The join queue: everyone (not bots) who joins a server waits for an administrator to call them regular or temporary.
/// A temporary member is removed from the server right away, or when they leave voice if they're in it; until then nothing
/// they do is counted in the activity stats, and what was counted before is deleted. Someone who comes back after being
/// temporary goes into the queue again, marked. Needs the Server Members Intent; turn off with <c>Newcomers:Queue</c> = false.
/// </summary>
public sealed partial class NewcomerWatcher(DiscordSocketClient discord, INewcomerStore store, IActivityStore activity, ActivityTracker tracker,
    DashboardNotices notices, LiveHub hub, TimeProvider clock, IConfiguration configuration, ILogger<NewcomerWatcher> logger) : IHostedService, IDisposable
{
    public void Dispose() => inviteCheck.Dispose();

    /// <summary>Joins this recent that happened while the bot was offline are put in the queue when the server comes back.</summary>
    private static readonly TimeSpan CatchUp = TimeSpan.FromDays(3);

    /// <summary>Temporary members still in a server: their activity isn't counted and leaving voice removes them.</summary>
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), byte> waiting = new();

    /// <summary>Temporary members who came with a temporary invite and haven't been in voice yet: nothing removes them until they have.</summary>
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), byte> waitVoice = new();

    /// <summary>One join at a time per server compares the invite counts, so two joins can't claim the same use.</summary>
    private readonly SemaphoreSlim inviteCheck = new(1, 1);
    private int loaded;

    public static bool Enabled(IConfiguration configuration) => configuration.GetValue("Newcomers:Queue", true);

    /// <summary>Whether a member is temporary and still in the server, so nothing of theirs is counted.</summary>
    public bool IsTemporary(ulong guildId, ulong userId) => waiting.ContainsKey((guildId, userId));

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (!Enabled(configuration))
            return Task.CompletedTask;
        tracker.Skip = IsTemporary;
        discord.UserJoined += OnJoinedAsync;
        discord.UserLeft += OnLeftAsync;
        discord.UserVoiceStateUpdated += OnVoiceAsync;
        discord.GuildAvailable += OnGuildAvailableAsync;
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        discord.UserJoined -= OnJoinedAsync;
        discord.UserLeft -= OnLeftAsync;
        discord.UserVoiceStateUpdated -= OnVoiceAsync;
        discord.GuildAvailable -= OnGuildAvailableAsync;
        return Task.CompletedTask;
    }

    /// <summary>
    /// Marks a member temporary: deletes their activity, stops counting it, and removes them from the server now, or when
    /// they leave voice if they're in it.
    /// </summary>
    public async Task<TemporaryOutcome> MarkTemporaryAsync(SocketGuild guild, ulong userId, IGuildUser admin, CancellationToken cancellationToken = default)
    {
        await LoadAsync(cancellationToken);
        if (!await store.DecideAsync(guild.Id, userId, NewcomerStatus.Temporary, admin.Id, clock.GetUtcNow(), cancellationToken))
            return TemporaryOutcome.NotPending;
        waiting[(guild.Id, userId)] = 0;
        hub.Refresh(guild.Id, "newcomers");
        tracker.Forget(guild.Id, userId);
        await activity.ForgetMemberAsync(guild.Id, userId, cancellationToken);
        if (guild.GetUser(userId) is { VoiceChannel: not null })
            return TemporaryOutcome.WaitingForVoice;
        return await RemoveAsync(guild, userId) ? TemporaryOutcome.Removed : TemporaryOutcome.Failed;
    }

    /// <summary>Keeps a pending or still-present temporary member as a regular one; their activity counts from now on.</summary>
    public async Task<bool> MarkRegularAsync(ulong guildId, ulong userId, ulong adminId, CancellationToken cancellationToken = default)
    {
        await LoadAsync(cancellationToken);
        if (!await store.DecideAsync(guildId, userId, NewcomerStatus.Regular, adminId, clock.GetUtcNow(), cancellationToken))
            return false;
        waiting.TryRemove((guildId, userId), out _);
        waitVoice.TryRemove((guildId, userId), out _);
        hub.Refresh(guildId, "newcomers");
        return true;
    }

    /// <summary>
    /// Makes an invite link whose joiners are temporary at once (and stay until they have been in voice and left it). The bot
    /// needs Create Invite in the channel and Manage Server to see which invite someone used. Null and a reason key on failure.
    /// </summary>
    public async Task<(TemporaryInvite? Invite, string? Problem)> CreateInviteAsync(SocketGuild guild, ulong channelId, ulong adminId, int maxUses,
        int hours, CancellationToken cancellationToken = default)
    {
        if (!guild.CurrentUser.GuildPermissions.ManageGuild)
            return (null, "Newcomers_InviteNeedsManage");
        if (guild.GetChannel(channelId) is not INestedChannel channel || !guild.CurrentUser.GetPermissions(channel).CreateInstantInvite)
            return (null, "Newcomers_InviteNeedsCreate");
        try
        {
            var created = await channel.CreateInviteAsync(hours * 3600, maxUses == 0 ? null : maxUses, isTemporary: false, isUnique: true,
                new RequestOptions { CancelToken = cancellationToken, AuditLogReason = "Temporary invite · HappyMix" });
            var now = clock.GetUtcNow();
            var invite = new TemporaryInvite(guild.Id, created.Code, channelId, adminId, now, now.AddHours(hours), maxUses, 0);
            await store.AddInviteAsync(invite, cancellationToken);
            hub.Refresh(guild.Id, "newcomers");
            return (invite, null);
        }
        catch (Discord.Net.HttpException error)
        {
            LogFailed(logger, guild.Id, error.Message);
            return (null, "Newcomers_InviteFailed");
        }
    }

    /// <summary>
    /// Whether the member who just joined came with one of the server's temporary invites: compares Discord's use counts with
    /// the last ones seen, and forgets invites that are gone.
    /// </summary>
    private async Task<TemporaryInvite?> InviteUsedAsync(SocketGuild guild)
    {
        var now = clock.GetUtcNow();
        await inviteCheck.WaitAsync();
        try
        {
            var tracked = await store.InvitesAsync(guild.Id);
            if (tracked.Count == 0)
                return null;
            var current = (await guild.GetInvitesAsync()).ToDictionary(invite => invite.Code, invite => invite.Uses ?? 0);
            var used = TemporaryInvites.Used(tracked.Where(invite => !invite.Expired(now) || current.ContainsKey(invite.Code)), current, now);
            foreach (var invite in tracked)
            {
                if (!current.TryGetValue(invite.Code, out int uses))
                    await store.RemoveInviteAsync(guild.Id, invite.Code);
                else if (uses != invite.Uses)
                    await store.SetInviteUsesAsync(guild.Id, invite.Code, uses);
            }
            return used;
        }
        catch (Exception error) when (error is Discord.Net.HttpException or InvalidOperationException or Microsoft.Data.Sqlite.SqliteException)
        {
            LogFailed(logger, guild.Id, error.Message);
            return null;
        }
        finally
        {
            inviteCheck.Release();
        }
    }

    /// <summary>Tries again to remove a temporary member who isn't in voice (after a failure, or an administrator's "Remove now").</summary>
    public async Task<bool> RemoveNowAsync(SocketGuild guild, ulong userId, CancellationToken cancellationToken = default)
    {
        await LoadAsync(cancellationToken);
        return waiting.ContainsKey((guild.Id, userId)) && await RemoveAsync(guild, userId);
    }

    private async Task OnJoinedAsync(SocketGuildUser user)
    {
        if (user.IsBot)
            return;
        await LoadAsync(CancellationToken.None);
        await RunAsync(() => store.JoinedAsync(user.Guild.Id, user.Id, user.DisplayName, user.Username, user.GetDisplayAvatarUrl(size: 64),
            user.JoinedAt ?? clock.GetUtcNow()), user.Guild.Id);
        // A guest with a temporary invite skips the queue: temporary at once, kept until they've been in voice and left it.
        if (await InviteUsedAsync(user.Guild) is { } invite
            && await store.DecideAsync(user.Guild.Id, user.Id, NewcomerStatus.Temporary, invite.CreatedBy, clock.GetUtcNow()))
        {
            waiting[(user.Guild.Id, user.Id)] = 0;
            waitVoice[(user.Guild.Id, user.Id)] = 0;
            tracker.Forget(user.Guild.Id, user.Id);
            await RunAsync(() => store.SetWaitForVoiceAsync(user.Guild.Id, user.Id, true), user.Guild.Id);
            await notices.AddAsync(user.Guild.Id, NoticeAudience.Admins, "NewcomerGuestJoined", [user.DisplayName], $"/newcomers/{user.Guild.Id}?view=temporary",
                $"guest:{user.Id}:{(user.JoinedAt ?? clock.GetUtcNow()).ToUnixTimeSeconds()}");
            hub.Refresh(user.Guild.Id, "newcomers");
            return;
        }
        await notices.AddAsync(user.Guild.Id, NoticeAudience.Admins, "NewcomerJoined", [user.DisplayName], $"/newcomers/{user.Guild.Id}",
            $"joined:{user.Id}:{(user.JoinedAt ?? clock.GetUtcNow()).ToUnixTimeSeconds()}");
        hub.Refresh(user.Guild.Id, "newcomers");
    }

    private async Task OnLeftAsync(SocketGuild guild, SocketUser user)
    {
        if (user.IsBot)
            return;
        waiting.TryRemove((guild.Id, user.Id), out _);
        waitVoice.TryRemove((guild.Id, user.Id), out _);
        await RunAsync(() => store.LeftAsync(guild.Id, user.Id, clock.GetUtcNow()), guild.Id);
        hub.Refresh(guild.Id, "newcomers");
    }

    /// <summary>
    /// A temporary member who leaves voice (not just moves) is removed from the server. A guest from a temporary invite counts
    /// as having been in voice once they join a channel.
    /// </summary>
    private async Task OnVoiceAsync(SocketUser user, SocketVoiceState before, SocketVoiceState after)
    {
        if (after.VoiceChannel is { Guild: var joined } && waitVoice.TryRemove((joined.Id, user.Id), out _))
            await RunAsync(() => store.SetWaitForVoiceAsync(joined.Id, user.Id, false), joined.Id);
        if (before.VoiceChannel is not { Guild: var guild } || after.VoiceChannel is not null || !IsTemporary(guild.Id, user.Id)
            || waitVoice.ContainsKey((guild.Id, user.Id)))
            return;
        await RemoveAsync(guild, user.Id);
    }

    /// <summary>
    /// When a server comes online: joins missed while offline go into the queue, and temporary members who left meanwhile or
    /// are no longer in voice are settled.
    /// </summary>
    private async Task OnGuildAvailableAsync(SocketGuild guild)
    {
        await LoadAsync(CancellationToken.None);
        var now = clock.GetUtcNow();
        try
        {
            var known = (await store.ListAsync(guild.Id)).ToDictionary(newcomer => newcomer.UserId);
            foreach (var user in guild.Users.Where(user => !user.IsBot && user.JoinedAt is { } at && at > now - CatchUp))
                if (!known.TryGetValue(user.Id, out var seen) || seen.JoinedAt < user.JoinedAt!.Value.AddMinutes(-1))
                    await store.JoinedAsync(guild.Id, user.Id, user.DisplayName, user.Username, user.GetDisplayAvatarUrl(size: 64), user.JoinedAt!.Value);
            foreach (var newcomer in known.Values.Where(newcomer => newcomer.Waiting))
            {
                if (guild.HasAllMembers && guild.GetUser(newcomer.UserId) is null)
                {
                    waiting.TryRemove((guild.Id, newcomer.UserId), out _);
                    waitVoice.TryRemove((guild.Id, newcomer.UserId), out _);
                    await store.LeftAsync(guild.Id, newcomer.UserId, now);
                }
                else if (guild.GetUser(newcomer.UserId) is { VoiceChannel: not null } && waitVoice.TryRemove((guild.Id, newcomer.UserId), out _))
                    await store.SetWaitForVoiceAsync(guild.Id, newcomer.UserId, false);
                else if (guild.GetUser(newcomer.UserId) is { VoiceChannel: null } && !waitVoice.ContainsKey((guild.Id, newcomer.UserId)))
                    await RemoveAsync(guild, newcomer.UserId);
            }
        }
        catch (Exception error) when (error is InvalidOperationException or Microsoft.Data.Sqlite.SqliteException)
        {
            LogFailed(logger, guild.Id, error.Message);
        }
    }

    private async Task<bool> RemoveAsync(SocketGuild guild, ulong userId)
    {
        IGuildUser? user = guild.GetUser(userId);
        try
        {
            user ??= await ((IGuild)guild).GetUserAsync(userId, CacheMode.AllowDownload);
            if (user is null)
            {
                waiting.TryRemove((guild.Id, userId), out _);
                await store.LeftAsync(guild.Id, userId, clock.GetUtcNow());
                return true;
            }
            await user.KickAsync("Temporary member · HappyMix");
            waiting.TryRemove((guild.Id, userId), out _);
            await store.RemovedAsync(guild.Id, userId, clock.GetUtcNow());
            LogRemoved(logger, guild.Id, userId);
            await notices.AddAsync(guild.Id, NoticeAudience.Admins, "NewcomerRemoved", [user.DisplayName ?? user.Username],
                $"/newcomers/{guild.Id}?view=temporary", $"removed:{userId}:{clock.GetUtcNow().ToUnixTimeSeconds()}");
            hub.Refresh(guild.Id, "newcomers");
            return true;
        }
        catch (Discord.Net.HttpException error)
        {
            string reason = error.DiscordCode == DiscordErrorCode.MissingPermissions || error.HttpCode == System.Net.HttpStatusCode.Forbidden
                ? "missing-permissions" : error.Reason ?? error.Message;
            await RunAsync(() => store.FailedAsync(guild.Id, userId, reason), guild.Id);
            LogRemoveFailed(logger, guild.Id, userId, reason);
            await notices.AddAsync(guild.Id, NoticeAudience.Admins, "NewcomerRemoveFailed", [user?.DisplayName ?? userId.ToString(System.Globalization.CultureInfo.InvariantCulture)],
                $"/newcomers/{guild.Id}?view=temporary", $"removefail:{userId}:{clock.GetUtcNow():yyyyMMddHH}");
            hub.Refresh(guild.Id, "newcomers");
            return false;
        }
    }

    /// <summary>Reads the temporary members still in their servers once, so the activity tracker skips them from the start.</summary>
    private async Task LoadAsync(CancellationToken cancellationToken)
    {
        if (Interlocked.Exchange(ref loaded, 1) == 1)
            return;
        foreach (var newcomer in await store.WaitingAsync(cancellationToken))
        {
            waiting[(newcomer.GuildId, newcomer.UserId)] = 0;
            if (newcomer.WaitForVoice)
                waitVoice[(newcomer.GuildId, newcomer.UserId)] = 0;
        }
    }

    private async Task RunAsync(Func<Task> write, ulong guildId)
    {
        try
        {
            await write();
        }
        catch (Exception error) when (error is InvalidOperationException or Microsoft.Data.Sqlite.SqliteException or OperationCanceledException)
        {
            LogFailed(logger, guildId, error.Message);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Removed temporary member {UserId} from server {GuildId}")]
    private static partial void LogRemoved(ILogger logger, ulong guildId, ulong userId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't remove temporary member {UserId} from server {GuildId}: {Reason}")]
    private static partial void LogRemoveFailed(ILogger logger, ulong guildId, ulong userId, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't update the join queue of server {GuildId}: {Reason}")]
    private static partial void LogFailed(ILogger logger, ulong guildId, string reason);
}
