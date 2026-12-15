using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Activity;

namespace HappyMix.Bot.Services;

/// <summary>
/// Once a minute, looks at everyone in voice (not in the AFK channel, not bots) and weighs the minute for their voice heat
/// map: with someone else unmuted, playing or streaming counts fully; alone and quiet counts half, or nothing in hours they
/// marked as work; deafened doesn't count, and mutes over half an hour are dropped (<see cref="VoiceSampler"/>). Minutes are
/// written every five minutes.
/// </summary>
public sealed partial class VoiceHabitTracker(DiscordSocketClient discord, IVoiceHabitStore store, TimeProvider clock,
    ILogger<VoiceHabitTracker> logger) : IHostedService, IDisposable
{
    private static readonly TimeSpan Tick = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan FlushEvery = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan ReloadWorkEvery = TimeSpan.FromMinutes(10);
    private readonly VoiceSampler sampler = new();
    private readonly SemaphoreSlim running = new(1, 1);
    private ILookup<(ulong Guild, ulong User), VoiceWorkHours> work = Array.Empty<VoiceWorkHours>().ToLookup(item => (item.GuildId, item.UserId));
    private DateTimeOffset workLoaded = DateTimeOffset.MinValue;
    private DateTimeOffset flushed;
    private ITimer? timer;

    public Task StartAsync(CancellationToken cancellationToken)
    {
        flushed = clock.GetUtcNow();
        timer = clock.CreateTimer(_ => _ = TickAsync(), null, Tick, Tick);
        return Task.CompletedTask;
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        timer?.Dispose();
        await FlushAsync();
    }

    public void Dispose()
    {
        timer?.Dispose();
        running.Dispose();
    }

    /// <summary>Work hours changed on the dashboard: read them again on the next minute.</summary>
    public void WorkHoursChanged() => workLoaded = DateTimeOffset.MinValue;

    private async Task TickAsync()
    {
        if (!await running.WaitAsync(0))
            return;
        try
        {
            if (discord.ConnectionState != ConnectionState.Connected)
                return;
            var now = clock.GetUtcNow();
            if (now - workLoaded > ReloadWorkEvery)
            {
                work = (await store.WorkHoursAsync(null, null)).ToLookup(item => (item.GuildId, item.UserId));
                workLoaded = now;
            }
            var inVoice = new HashSet<(ulong Guild, ulong User)>();
            foreach (var guild in discord.Guilds)
                foreach (var channel in guild.VoiceChannels.Where(channel => channel.Id != guild.AFKChannel?.Id))
                {
                    var people = channel.ConnectedUsers.Where(user => !user.IsBot).ToArray();
                    foreach (var user in people)
                    {
                        inVoice.Add((guild.Id, user.Id));
                        bool deafened = user.IsSelfDeafened || user.IsDeafened;
                        bool isMuted = deafened || user.IsSelfMuted || user.IsMuted;
                        bool withOthers = people.Any(other => other.Id != user.Id && !ActivityTracker.IsMuted(other));
                        bool playing = user.Activities.Any(activity => activity.Type == ActivityType.Playing);
                        bool streaming = user.IsStreaming || user.IsVideoing || user.Activities.Any(activity => activity.Type == ActivityType.Streaming);
                        var hours = work[(guild.Id, user.Id)];
                        bool workHour = hours.Any() && VoiceHabits.InWorkHours(hours, now);
                        sampler.Sample(guild.Id, user.Id, now, isMuted, VoiceHabits.Weight(deafened, withOthers, playing, streaming, workHour));
                    }
                }
            sampler.KeepOnly(inVoice);
            if (now - flushed >= FlushEvery)
            {
                flushed = now;
                await FlushAsync();
            }
        }
        catch (Exception error) when (error is InvalidOperationException or Microsoft.Data.Sqlite.SqliteException or TimeoutException)
        {
            LogFailed(logger, error.Message);
        }
        finally
        {
            running.Release();
        }
    }

    private async Task FlushAsync()
    {
        var minutes = sampler.Take();
        try
        {
            await store.AddMinutesAsync(minutes);
        }
        catch (Exception error) when (error is InvalidOperationException or Microsoft.Data.Sqlite.SqliteException or TimeoutException)
        {
            LogFailed(logger, error.Message);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't record voice habits: {Reason}")]
    private static partial void LogFailed(ILogger logger, string reason);
}
