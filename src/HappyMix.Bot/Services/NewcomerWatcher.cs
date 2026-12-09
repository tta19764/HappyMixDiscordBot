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
    DashboardNotices notices, LiveHub hub, TimeProvider clock, IConfiguration configuration, ILogger<NewcomerWatcher> logger) : IHostedService
{
    /// <summary>Joins this recent that happened while the bot was offline are put in the queue when the server comes back.</summary>
    private static readonly TimeSpan CatchUp = TimeSpan.FromDays(3);

    /// <summary>Temporary members still in a server: their activity isn't counted and leaving voice removes them.</summary>
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), byte> waiting = new();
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
        hub.Refresh(guildId, "newcomers");
        return true;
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
        await RunAsync(() => store.JoinedAsync(user.Guild.Id, user.Id, user.DisplayName, user.Username, user.GetDisplayAvatarUrl(size: 64),
            user.JoinedAt ?? clock.GetUtcNow()), user.Guild.Id);
        await notices.AddAsync(user.Guild.Id, NoticeAudience.Admins, "NewcomerJoined", [user.DisplayName], $"/newcomers/{user.Guild.Id}",
            $"joined:{user.Id}:{(user.JoinedAt ?? clock.GetUtcNow()).ToUnixTimeSeconds()}");
        hub.Refresh(user.Guild.Id, "newcomers");
    }

    private async Task OnLeftAsync(SocketGuild guild, SocketUser user)
    {
        if (user.IsBot)
            return;
        waiting.TryRemove((guild.Id, user.Id), out _);
        await RunAsync(() => store.LeftAsync(guild.Id, user.Id, clock.GetUtcNow()), guild.Id);
        hub.Refresh(guild.Id, "newcomers");
    }

    /// <summary>A temporary member who leaves voice (not just moves) is removed from the server.</summary>
    private async Task OnVoiceAsync(SocketUser user, SocketVoiceState before, SocketVoiceState after)
    {
        if (before.VoiceChannel is not { Guild: var guild } || after.VoiceChannel is not null || !IsTemporary(guild.Id, user.Id))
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
                    await store.LeftAsync(guild.Id, newcomer.UserId, now);
                }
                else if (guild.GetUser(newcomer.UserId) is { VoiceChannel: null })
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
            waiting[(newcomer.GuildId, newcomer.UserId)] = 0;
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
