using System.Collections.Concurrent;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;

namespace HappyMix.Bot.Services;

/// <summary>
/// Counts time members spend in voice channels and the messages they send (only the count, never the text), per channel and day.
/// Open voice stretches are written every few minutes, when someone leaves or moves, and on shutdown, so a restart loses
/// at most a few minutes. A channel's voice time counts once while anyone is in it, however many people are there. Time a member
/// spends muted (by themself or by a moderator, deafened included) is counted apart, as part of their voice time. Voice in the AFK channel and bots in voice aren't counted; messages from bots and webhooks are. Turn off with <c>Activity:Track</c> = false.
/// </summary>
public sealed partial class ActivityTracker(DiscordSocketClient discord, IActivityStore store, TimeProvider clock, IConfiguration configuration,
    LiveHub hub, ILogger<ActivityTracker> logger) : IHostedService, IDisposable
{
    private static readonly TimeSpan FlushEvery = TimeSpan.FromMinutes(5);
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), (ulong Channel, DateTimeOffset Since)> sessions = new();
    /// <summary>Voice channels with anyone in them, since when: a channel's time counts once, however many people are there.</summary>
    private readonly ConcurrentDictionary<(ulong Guild, ulong Channel), DateTimeOffset> occupied = new();
    /// <summary>Members in voice with their microphone off, in which channel and since when.</summary>
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), (ulong Channel, DateTimeOffset Since)> muted = new();
    private readonly object gate = new();
    private ITimer? timer;

    public static bool Enabled(IConfiguration configuration) => configuration.GetValue("Activity:Track", true);

    /// <summary>Members whose activity isn't counted (temporary members), by server and member; set by the join queue.</summary>
    public Func<ulong, ulong, bool> Skip { get; set; } = (_, _) => false;

    /// <summary>
    /// Drops a member's open voice stretches without saving them, and the channel's own stretch when nobody else is there,
    /// so a member marked temporary leaves no trace.
    /// </summary>
    public void Forget(ulong guildId, ulong userId)
    {
        lock (gate)
        {
            muted.TryRemove((guildId, userId), out _);
            if (sessions.TryRemove((guildId, userId), out var open)
                && !sessions.Any(item => item.Key.Guild == guildId && item.Value.Channel == open.Channel))
                occupied.TryRemove((guildId, open.Channel), out _);
        }
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (!Enabled(configuration))
            return Task.CompletedTask;
        discord.GuildAvailable += OnGuildAvailableAsync;
        discord.JoinedGuild += OnGuildAvailableAsync;
        discord.UserVoiceStateUpdated += OnVoiceAsync;
        discord.MessageReceived += OnMessageAsync;
        discord.Disconnected += OnDisconnectedAsync;
        discord.Connected += OnConnectedAsync;
        timer = clock.CreateTimer(_ => _ = FlushAsync(closeAll: false), null, FlushEvery, FlushEvery);
        return Task.CompletedTask;
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        discord.GuildAvailable -= OnGuildAvailableAsync;
        discord.JoinedGuild -= OnGuildAvailableAsync;
        discord.UserVoiceStateUpdated -= OnVoiceAsync;
        discord.MessageReceived -= OnMessageAsync;
        discord.Disconnected -= OnDisconnectedAsync;
        discord.Connected -= OnConnectedAsync;
        timer?.Dispose();
        await FlushAsync(closeAll: true);
    }

    public void Dispose() => timer?.Dispose();

    /// <summary>Starts counting everyone already in voice when a server comes online (after a start or reconnect).</summary>
    private async Task OnGuildAvailableAsync(SocketGuild guild)
    {
        var now = clock.GetUtcNow();
        lock (gate)
            foreach (var channel in guild.VoiceChannels.Where(channel => channel.Id != guild.AFKChannel?.Id))
                foreach (var user in channel.ConnectedUsers.Where(user => !user.IsBot && !Skip(guild.Id, user.Id)))
                {
                    sessions.TryAdd((guild.Id, user.Id), (channel.Id, now));
                    occupied.TryAdd((guild.Id, channel.Id), now);
                    if (IsMuted(user))
                        muted.TryAdd((guild.Id, user.Id), (channel.Id, now));
                }
        await RunAsync(() => store.StartAsync(guild.Id, now), guild.Id);
    }

    /// <summary>After a resumed connection Discord doesn't announce servers again, so everyone in voice is picked up here.</summary>
    private async Task OnConnectedAsync()
    {
        foreach (var guild in discord.Guilds.Where(guild => guild.IsConnected))
            await OnGuildAvailableAsync(guild);
    }

    /// <summary>While disconnected the bot can't see who leaves, so open stretches end here and start again when the server is back.</summary>
    private Task OnDisconnectedAsync(Exception _) => FlushAsync(closeAll: true);

    private Task OnVoiceAsync(SocketUser user, SocketVoiceState before, SocketVoiceState after)
    {
        if (user.IsBot)
            return Task.CompletedTask;
        var guild = after.VoiceChannel?.Guild ?? before.VoiceChannel?.Guild;
        if (guild is null)
            return Task.CompletedTask;
        if (Skip(guild.Id, user.Id))
        {
            Forget(guild.Id, user.Id);
            return Task.CompletedTask;
        }
        var now = clock.GetUtcNow();
        var key = (guild.Id, user.Id);
        if (before.VoiceChannel?.Id != after.VoiceChannel?.Id)
            hub.Refresh(guild.Id, "voice", TimeSpan.FromSeconds(10));
        var writes = new List<Task>();
        lock (gate)
        {
            // A muted stretch ends when the member unmutes, moves or leaves, and starts while muted in a counted channel.
            bool mutedNow = after.VoiceChannel is { } here && here.Id != guild.AFKChannel?.Id && IsMuted(after);
            if (muted.TryGetValue(key, out var quiet) && (!mutedNow || quiet.Channel != after.VoiceChannel?.Id)
                && muted.TryRemove(key, out quiet))
            {
                var stretch = quiet;
                writes.Add(RunAsync(() => store.AddMutedAsync(guild.Id, user.Id, stretch.Channel, stretch.Since, now), guild.Id));
            }
            if (mutedNow)
                muted.TryAdd(key, (after.VoiceChannel!.Id, now));
            if (before.VoiceChannel?.Id == after.VoiceChannel?.Id)
                return Task.WhenAll(writes);

            if (sessions.TryRemove(key, out var open))
            {
                writes.Add(RunAsync(() => store.AddVoiceAsync(guild.Id, user.Id, open.Channel, open.Since, now), guild.Id));
                // The last one out ends the channel's stretch.
                if (!sessions.Any(item => item.Key.Guild == guild.Id && item.Value.Channel == open.Channel)
                    && occupied.TryRemove((guild.Id, open.Channel), out var since))
                    writes.Add(RunAsync(() => store.AddChannelVoiceAsync(guild.Id, open.Channel, since, now), guild.Id));
            }
            if (after.VoiceChannel is { } joined && joined.Id != guild.AFKChannel?.Id)
            {
                sessions[key] = (joined.Id, now);
                occupied.TryAdd((guild.Id, joined.Id), now);
                writes.Add(RunAsync(() => store.VoiceJoinedAsync(guild.Id, user.Id, now), guild.Id));
            }
        }
        return Task.WhenAll(writes);
    }

    private Task OnMessageAsync(SocketMessage message)
    {
        // Bot and webhook posts count too (HappyMix's own announcements included), so channels the bots use stay active.
        if (message is not SocketUserMessage { Channel: SocketGuildChannel channel })
            return Task.CompletedTask;
        // Threads count for their parent channel, so a busy forum or channel shows its threads' messages.
        if (Skip(channel.Guild.Id, message.Author.Id))
            return Task.CompletedTask;
        ulong channelId = channel is SocketThreadChannel { ParentChannel: { } parent } ? parent.Id : channel.Id;
        _ = RunAsync(() => store.AddMessageAsync(channel.Guild.Id, message.Author.Id, channelId, message.Timestamp), channel.Guild.Id);
        return Task.CompletedTask;
    }

    /// <summary>Writes open voice stretches up to now; with <paramref name="closeAll"/> they also end.</summary>
    private async Task FlushAsync(bool closeAll)
    {
        var now = clock.GetUtcNow();
        foreach (var (key, open) in sessions.ToArray())
        {
            if (closeAll)
            {
                if (!sessions.TryRemove(new KeyValuePair<(ulong, ulong), (ulong, DateTimeOffset)>(key, open)))
                    continue;
            }
            else if (!sessions.TryUpdate(key, (open.Channel, now), open))
                continue;
            await RunAsync(() => store.AddVoiceAsync(key.Guild, key.User, open.Channel, open.Since, now), key.Guild);
        }
        foreach (var (key, since) in occupied.ToArray())
        {
            if (closeAll)
            {
                if (!occupied.TryRemove(new KeyValuePair<(ulong, ulong), DateTimeOffset>(key, since)))
                    continue;
            }
            else if (!occupied.TryUpdate(key, now, since))
                continue;
            await RunAsync(() => store.AddChannelVoiceAsync(key.Guild, key.Channel, since, now), key.Guild);
        }
        foreach (var (key, open) in muted.ToArray())
        {
            if (closeAll)
            {
                if (!muted.TryRemove(new KeyValuePair<(ulong, ulong), (ulong, DateTimeOffset)>(key, open)))
                    continue;
            }
            else if (!muted.TryUpdate(key, (open.Channel, now), open))
                continue;
            await RunAsync(() => store.AddMutedAsync(key.Guild, key.User, open.Channel, open.Since, now), key.Guild);
        }
    }

    /// <summary>Muted by themself or by a moderator; deafened counts too, since Discord turns the microphone off with it.</summary>
    internal static bool IsMuted(IVoiceState state) => state.IsSelfMuted || state.IsMuted || state.IsSelfDeafened || state.IsDeafened;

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

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't save activity for server {GuildId}: {Reason}")]
    private static partial void LogFailed(ILogger logger, ulong guildId, string reason);
}
