namespace HappyMix.Application.Abstractions.Activity;

/// <summary>Time in voice and messages sent for one member or channel over a period, and when it was last active (all time).</summary>
/// <param name="MutedSeconds">Members: the part of their voice time spent muted. Channels: 0.</param>
public sealed record ActivityTotal(ulong Id, long VoiceSeconds, int Messages, DateTimeOffset? LastSeen, long MutedSeconds = 0);

/// <summary>A server's or a member's activity on one UTC day.</summary>
/// <param name="VoiceSeconds">Time members spent in voice, added up per member.</param>
/// <param name="MutedSeconds">The part of <paramref name="VoiceSeconds"/> spent muted.</param>
/// <param name="BotMessages">The part of <paramref name="Messages"/> sent by bots.</param>
/// <summary>When a member last joined voice (unknown for time before it was recorded) and when they were last seen there.</summary>
public sealed record LastVoice(DateTimeOffset? Joined, DateTimeOffset? Seen)
{
    public DateTimeOffset? When => Joined ?? Seen;
}

public sealed record ActivityDay(DateOnly Day, long VoiceSeconds, int Messages, int People, long MutedSeconds = 0, int BotMessages = 0);

/// <summary>Per-day voice time and message counts by server, member and channel. Only counts are kept, never message text.</summary>
public interface IActivityStore
{
    /// <summary>Remembers when tracking started in a server (the first call wins).</summary>
    Task StartAsync(ulong guildId, DateTimeOffset now, CancellationToken cancellationToken = default);

    Task<DateTimeOffset?> TrackingSinceAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Adds time spent in a voice channel; a stretch over midnight (UTC) is split between the days.</summary>
    Task AddVoiceAsync(ulong guildId, ulong userId, ulong channelId, DateTimeOffset from, DateTimeOffset until, CancellationToken cancellationToken = default);

    /// <summary>Adds time a voice channel had anyone in it (counted once, however many people), split by UTC day.</summary>
    Task AddChannelVoiceAsync(ulong guildId, ulong channelId, DateTimeOffset from, DateTimeOffset until, CancellationToken cancellationToken = default);

    /// <summary>Adds time a member spent muted in a voice channel, split by UTC day.</summary>
    Task AddMutedAsync(ulong guildId, ulong userId, ulong channelId, DateTimeOffset from, DateTimeOffset until, CancellationToken cancellationToken = default);

    Task AddMessageAsync(ulong guildId, ulong userId, ulong channelId, DateTimeOffset at, CancellationToken cancellationToken = default);

    /// <summary>Totals per member since <paramref name="since"/> (all time when null).</summary>
    Task<IReadOnlyList<ActivityTotal>> MembersAsync(ulong guildId, DateTimeOffset? since, CancellationToken cancellationToken = default);

    /// <summary>Notes that a member joined a voice channel (not the AFK one).</summary>
    Task VoiceJoinedAsync(ulong guildId, ulong userId, DateTimeOffset at, CancellationToken cancellationToken = default);

    /// <summary>Each member's last voice join and the last time they were seen in voice.</summary>
    Task<IReadOnlyDictionary<ulong, LastVoice>> LastVoiceAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Totals per channel since <paramref name="since"/> (all time when null); voice time is time with anyone in the channel.</summary>
    Task<IReadOnlyList<ActivityTotal>> ChannelsAsync(ulong guildId, DateTimeOffset? since, CancellationToken cancellationToken = default);

    /// <summary>The server's activity per UTC day since <paramref name="since"/>; messages of <paramref name="bots"/> are counted apart too.</summary>
    Task<IReadOnlyList<ActivityDay>> DaysAsync(ulong guildId, DateTimeOffset since, IReadOnlyCollection<ulong>? bots = null,
        CancellationToken cancellationToken = default);

    /// <summary>One member's totals per channel since <paramref name="since"/> (all time when null).</summary>
    Task<IReadOnlyList<ActivityTotal>> MemberChannelsAsync(ulong guildId, ulong userId, DateTimeOffset? since, CancellationToken cancellationToken = default);

    /// <summary>One member's activity per UTC day since <paramref name="since"/>.</summary>
    Task<IReadOnlyList<ActivityDay>> MemberDaysAsync(ulong guildId, ulong userId, DateTimeOffset since, CancellationToken cancellationToken = default);

    /// <summary>Deletes everything counted for one member in a server (a temporary member never shows in the stats).</summary>
    Task ForgetMemberAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Drops the rows of channels that were deleted, so they leave the lists.</summary>
    Task ForgetChannelsAsync(ulong guildId, IReadOnlyCollection<ulong> channelIds, CancellationToken cancellationToken = default);
}
