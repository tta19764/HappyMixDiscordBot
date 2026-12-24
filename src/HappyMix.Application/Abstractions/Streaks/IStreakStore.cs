namespace HappyMix.Application.Abstractions.Streaks;

/// <summary>Where a member is reminded: by a private message, in the app and the dashboard's bell, or in a channel of the server.</summary>
public enum StreakTarget { Message, App, Channel }

/// <summary>A reminder's message in Discord.</summary>
public sealed record StreakMessage(ulong ChannelId, ulong MessageId);

/// <summary>Something a member wants to do every day, such as a TikTok streak with a friend.</summary>
/// <param name="FirstAt">Minutes after midnight, in the server's time zone, of a day's first reminder.</param>
/// <param name="Every">Minutes between the reminders after it, until the day is done; 0 for only one a day.</param>
/// <param name="ChannelId">For <see cref="StreakTarget.Channel"/>.</param>
/// <param name="StartDays">Days in a row before <paramref name="StartDay"/>, as the member said.</param>
/// <param name="StartDay">The first day counted here.</param>
/// <param name="Message">The last reminder, while its day isn't done.</param>
public sealed record Streak(Guid Id, ulong GuildId, ulong UserId, string Name, int FirstAt, int Every, StreakTarget Target, ulong? ChannelId, bool Enabled,
    int StartDays, DateOnly StartDay, DateTimeOffset? RemindedAt = null, StreakMessage? Message = null);

public interface IStreakStore
{
    Task<IReadOnlyList<Streak>> ListAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Every streak with reminders on.</summary>
    Task<IReadOnlyList<Streak>> EnabledAsync(CancellationToken cancellationToken = default);

    Task<Streak?> FindAsync(Guid id, CancellationToken cancellationToken = default);

    /// <summary>Adds the streak or changes what its owner chooses; its last reminder stays as it was.</summary>
    Task SaveAsync(Streak streak, CancellationToken cancellationToken = default);

    Task RemoveAsync(Guid id, CancellationToken cancellationToken = default);

    Task SetRemindedAsync(Guid id, DateTimeOffset? at, StreakMessage? message, CancellationToken cancellationToken = default);

    /// <summary>The days that were done, of several streaks.</summary>
    Task<ILookup<Guid, DateOnly>> DaysAsync(IReadOnlyCollection<Guid> streaks, CancellationToken cancellationToken = default);

    Task SetDayAsync(Guid id, DateOnly day, bool done, CancellationToken cancellationToken = default);
}

/// <param name="Later">Nothing was sent because Discord isn't connected: try again soon.</param>
/// <param name="Message">What was sent, unless it went to the app or couldn't be sent.</param>
public sealed record StreakDelivery(bool Later, StreakMessage? Message = null);

public interface IStreakNotifier
{
    /// <summary>Reminds the member that <paramref name="day"/> isn't done; the reminder before it goes away.</summary>
    Task<StreakDelivery> RemindAsync(Streak streak, int days, DateOnly day, CancellationToken cancellationToken);

    /// <summary>The last reminder now says that the day is done.</summary>
    Task DoneAsync(Streak streak, int days, CancellationToken cancellationToken);

    /// <summary>Takes the last reminder away.</summary>
    Task RemoveAsync(Streak streak, CancellationToken cancellationToken);
}
