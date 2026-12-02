namespace HappyMix.Application.Abstractions.Activity;

/// <summary>Time in voice and messages sent for one member or channel over a period, and when it was last active (all time).</summary>
public sealed record ActivityTotal(ulong Id, long VoiceSeconds, int Messages, DateTimeOffset? LastSeen);

/// <summary>A server's activity on one UTC day.</summary>
public sealed record ActivityDay(DateOnly Day, long VoiceSeconds, int Messages, int People);

/// <summary>Per-day voice time and message counts by server, member and channel. Only counts are kept, never message text.</summary>
public interface IActivityStore
{
    /// <summary>Remembers when tracking started in a server (the first call wins).</summary>
    Task StartAsync(ulong guildId, DateTimeOffset now, CancellationToken cancellationToken = default);

    Task<DateTimeOffset?> TrackingSinceAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Adds time spent in a voice channel; a stretch over midnight (UTC) is split between the days.</summary>
    Task AddVoiceAsync(ulong guildId, ulong userId, ulong channelId, DateTimeOffset from, DateTimeOffset until, CancellationToken cancellationToken = default);

    Task AddMessageAsync(ulong guildId, ulong userId, ulong channelId, DateTimeOffset at, CancellationToken cancellationToken = default);

    /// <summary>Totals per member since <paramref name="since"/> (all time when null).</summary>
    Task<IReadOnlyList<ActivityTotal>> MembersAsync(ulong guildId, DateTimeOffset? since, CancellationToken cancellationToken = default);

    /// <summary>Totals per channel since <paramref name="since"/> (all time when null).</summary>
    Task<IReadOnlyList<ActivityTotal>> ChannelsAsync(ulong guildId, DateTimeOffset? since, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ActivityDay>> DaysAsync(ulong guildId, DateTimeOffset since, CancellationToken cancellationToken = default);

    /// <summary>Drops the rows of channels that were deleted, so they leave the lists.</summary>
    Task ForgetChannelsAsync(ulong guildId, IReadOnlyCollection<ulong> channelIds, CancellationToken cancellationToken = default);
}
