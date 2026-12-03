using System.Collections.Concurrent;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;

namespace HappyMix.Bot.Services;

/// <summary>
/// Counts time members spend in voice channels and the messages they send (only the count, never the text), per channel and day.
/// Open voice stretches are written every few minutes, when someone leaves or moves, and on shutdown, so a restart loses
/// at most a few minutes. Voice in the AFK channel and bots in voice aren't counted; messages from bots and webhooks are. Turn off with <c>Activity:Track</c> = false.
/// </summary>
public sealed partial class ActivityTracker(DiscordSocketClient discord, IActivityStore store, TimeProvider clock, IConfiguration configuration,
    ILogger<ActivityTracker> logger) : IHostedService, IDisposable
{
    private static readonly TimeSpan FlushEvery = TimeSpan.FromMinutes(5);
    private readonly ConcurrentDictionary<(ulong Guild, ulong User), (ulong Channel, DateTimeOffset Since)> sessions = new();
    private ITimer? timer;

    public static bool Enabled(IConfiguration configuration) => configuration.GetValue("Activity:Track", true);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (!Enabled(configuration))
            return Task.CompletedTask;
        discord.GuildAvailable += OnGuildAvailableAsync;
        discord.JoinedGuild += OnGuildAvailableAsync;
        discord.UserVoiceStateUpdated += OnVoiceAsync;
        discord.MessageReceived += OnMessageAsync;
        discord.Disconnected += OnDisconnectedAsync;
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
        timer?.Dispose();
        await FlushAsync(closeAll: true);
    }

    public void Dispose() => timer?.Dispose();

    /// <summary>Starts counting everyone already in voice when a server comes online (after a start or reconnect).</summary>
    private async Task OnGuildAvailableAsync(SocketGuild guild)
    {
        var now = clock.GetUtcNow();
        foreach (var channel in guild.VoiceChannels.Where(channel => channel.Id != guild.AFKChannel?.Id))
            foreach (var user in channel.ConnectedUsers.Where(user => !user.IsBot))
                sessions.TryAdd((guild.Id, user.Id), (channel.Id, now));
        await RunAsync(() => store.StartAsync(guild.Id, now), guild.Id);
    }

    /// <summary>While disconnected the bot can't see who leaves, so open stretches end here and start again when the server is back.</summary>
    private Task OnDisconnectedAsync(Exception _) => FlushAsync(closeAll: true);

    private Task OnVoiceAsync(SocketUser user, SocketVoiceState before, SocketVoiceState after)
    {
        if (user.IsBot || (before.VoiceChannel?.Id == after.VoiceChannel?.Id))
            return Task.CompletedTask;
        var guild = after.VoiceChannel?.Guild ?? before.VoiceChannel?.Guild;
        if (guild is null)
            return Task.CompletedTask;
        var now = clock.GetUtcNow();
        var key = (guild.Id, user.Id);
        Task write = Task.CompletedTask;
        if (sessions.TryRemove(key, out var open))
            write = RunAsync(() => store.AddVoiceAsync(guild.Id, user.Id, open.Channel, open.Since, now), guild.Id);
        if (after.VoiceChannel is { } joined && joined.Id != guild.AFKChannel?.Id)
            sessions[key] = (joined.Id, now);
        return write;
    }

    private Task OnMessageAsync(SocketMessage message)
    {
        // Bot and webhook posts count too (HappyMix's own announcements included), so channels the bots use stay active.
        if (message is not SocketUserMessage { Channel: SocketGuildChannel channel })
            return Task.CompletedTask;
        // Threads count for their parent channel, so a busy forum or channel shows its threads' messages.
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

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't save activity for server {GuildId}: {Reason}")]
    private static partial void LogFailed(ILogger logger, ulong guildId, string reason);
}
