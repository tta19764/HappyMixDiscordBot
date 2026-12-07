namespace HappyMix.Application.Abstractions.Profiles;

/// <summary>
/// A person's birthday. The year is optional and only the person sees it; other members see day and month.
/// It belongs to the Discord account, so every server the person shares with HappyMix shows it.
/// </summary>
public sealed record Birthday(ulong UserId, int Month, int Day, int? Year = null)
{
    /// <summary>A valid date (29 February allowed), with a year from 1900 up to this year.</summary>
    public static Birthday? Create(ulong userId, int month, int day, int? year, int thisYear)
    {
        if (month is < 1 or > 12 || day < 1 || day > DateTime.DaysInMonth(2024, month))
            return null;
        if (year is { } value && (value < 1900 || value > thisYear || (month == 2 && day == 29 && !DateTime.IsLeapYear(value))))
            return null;
        return new Birthday(userId, month, day, year);
    }

    /// <summary>The next birthday on or after <paramref name="today"/>; 29 February falls on 28 February in other years.</summary>
    public DateOnly Next(DateOnly today)
    {
        var date = On(today.Year);
        return date >= today ? date : On(today.Year + 1);
    }

    private DateOnly On(int year) => new(year, Month, Math.Min(Day, DateTime.DaysInMonth(year, Month)));
}

public interface IBirthdayStore
{
    Task<Birthday?> GetAsync(ulong userId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Birthday>> ListForAsync(IReadOnlyCollection<ulong> userIds, CancellationToken cancellationToken = default);
    Task SaveAsync(Birthday birthday, CancellationToken cancellationToken = default);
    Task RemoveAsync(ulong userId, CancellationToken cancellationToken = default);

    /// <summary>How many days before a member's birthday this person wants messages in this server, soonest first; empty when off.</summary>
    Task<IReadOnlyList<int>> GetAlertsAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Replaces the person's choices; an empty list turns birthday messages off.</summary>
    Task SetAlertsAsync(ulong guildId, ulong userId, IReadOnlyCollection<int> daysBefore, CancellationToken cancellationToken = default);

    /// <summary>Every chosen time of everyone who asked for birthday messages, in every server.</summary>
    Task<IReadOnlyList<BirthdayAlert>> AlertsAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Notes that the message for one chosen time was sent; false when it already was (so it isn't sent twice).
    /// </summary>
    Task<bool> MarkSentAsync(ulong guildId, ulong userId, ulong birthdayUserId, int year, int daysBefore, CancellationToken cancellationToken = default);
}

/// <summary>Someone who wants a message <see cref="DaysBefore"/> days before other members' birthdays (0 = on the day).</summary>
public sealed record BirthdayAlert(ulong GuildId, ulong UserId, int DaysBefore)
{
    /// <summary>Quick picks on the Profile page: on the day, a day, 3 days, a week, two weeks or a month before.</summary>
    public static readonly int[] Choices = [0, 1, 3, 7, 14, 30];

    /// <summary>The most days before a birthday a message can come: a year.</summary>
    public const int MaxDays = 365;

    /// <summary>How many times one person can choose.</summary>
    public const int MaxTimes = 10;

    /// <summary>
    /// The person's times: the ticked quick picks plus the typed numbers (separated by commas or spaces), each from 0 to
    /// <see cref="MaxDays"/>, soonest first, at most <see cref="MaxTimes"/>. Null when something typed isn't such a number.
    /// </summary>
    public static IReadOnlyList<int>? Parse(IEnumerable<int>? picked, string? typed)
    {
        var days = new SortedSet<int>((picked ?? []).Where(value => value is >= 0 and <= MaxDays));
        foreach (string part in (typed ?? "").Split([',', ';', ' '], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (!int.TryParse(part, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out int value) || value > MaxDays)
                return null;
            days.Add(value);
        }
        return days.Count > MaxTimes ? null : days.ToArray();
    }
}
