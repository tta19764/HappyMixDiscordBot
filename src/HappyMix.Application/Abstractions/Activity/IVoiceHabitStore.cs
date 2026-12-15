namespace HappyMix.Application.Abstractions.Activity;

/// <summary>Weighted minutes a member spent in voice in one UTC hour (<see cref="Hour"/> is the hour's start).</summary>
public sealed record VoiceMinutes(ulong GuildId, ulong UserId, DateTimeOffset Hour, double Minutes);

/// <summary>Weekly hours a member works while sitting in voice: alone, quiet time in them doesn't count as free time.</summary>
public sealed record VoiceWorkHours(Guid Id, ulong GuildId, ulong UserId, DayOfWeek Day, TimeOnly Start, TimeOnly End, string TimeZone);

/// <summary>When a change of availability was last suggested to a member, and whether they turned it down (or took it).</summary>
public sealed record VoiceSuggestion(ulong GuildId, ulong UserId, DateTimeOffset SuggestedAt, DateTimeOffset? DismissedAt);

/// <summary>Voice habits: hourly voice minutes, "I work in voice" hours and availability suggestions.</summary>
public interface IVoiceHabitStore
{
    /// <summary>Adds minutes to each member's hour (rows add up).</summary>
    Task AddMinutesAsync(IReadOnlyList<VoiceMinutes> minutes, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<VoiceMinutes>> MinutesAsync(ulong guildId, IReadOnlyCollection<ulong> userIds, DateTimeOffset since,
        CancellationToken cancellationToken = default);

    /// <summary>Server members with voice minutes since a time, for the weekly suggestion check.</summary>
    Task<IReadOnlyList<(ulong GuildId, ulong UserId)>> MembersAsync(DateTimeOffset since, CancellationToken cancellationToken = default);

    Task PruneAsync(DateTimeOffset before, CancellationToken cancellationToken = default);

    /// <summary>Work hours of one member, or of everyone when <paramref name="userId"/> is null.</summary>
    Task<IReadOnlyList<VoiceWorkHours>> WorkHoursAsync(ulong? guildId, ulong? userId, CancellationToken cancellationToken = default);

    Task AddWorkHoursAsync(VoiceWorkHours hours, CancellationToken cancellationToken = default);

    Task<bool> RemoveWorkHoursAsync(ulong guildId, ulong userId, Guid id, CancellationToken cancellationToken = default);

    Task<VoiceSuggestion?> SuggestionAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    Task SaveSuggestionAsync(VoiceSuggestion suggestion, CancellationToken cancellationToken = default);
}
