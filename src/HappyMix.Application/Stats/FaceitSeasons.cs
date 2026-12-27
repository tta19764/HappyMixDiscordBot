namespace HappyMix.Application.Stats;

/// <param name="EndsAt">When FACEIT closed it, or will; null when no source says.</param>
public sealed record FaceitSeason(int Number, DateTimeOffset StartsAt, DateTimeOffset? EndsAt);

/// <summary>
/// FACEIT's CS2 seasons. To add the next one, write one more line below: it starts by itself when its time comes.
/// docs/FACEIT_SEASONS.md says how, and where these dates are from. Valve's Premier seasons are others and aren't here.
/// </summary>
public static class FaceitSeasons
{
    // Oldest first, in UTC. "Day only": FACEIT named no hour, so the whole day counts.
    public static readonly IReadOnlyList<FaceitSeason> All =
    [
        new(1, Utc(2023, 9, 28), null), // Day only. The end isn't confirmed (the last days of January 2024).
        new(2, Utc(2024, 2, 16, 14), Utc(2024, 6, 30, 21, 59)),
        new(3, Utc(2024, 7, 4), Utc(2024, 11, 10, 23, 59)), // Start: day only.
        new(4, Utc(2024, 11, 26), null), // Day only. The end isn't confirmed (a Sunday, probably March 30, 2025).
        new(5, Utc(2025, 4, 8), Utc(2025, 7, 20, 23, 59)), // Both days only.
        new(6, Utc(2025, 7, 22, 13), Utc(2025, 11, 16, 18)),
        new(7, Utc(2025, 11, 19, 17), Utc(2026, 4, 21, 10, 59)),
        new(8, Utc(2026, 4, 22, 11), Utc(2026, 8, 4, 10, 59)),
        new(9, Utc(2026, 8, 5), Utc(2026, 12, 8, 16)), // Start: day only.
        new(10, Utc(2026, 12, 9, 12), null)
    ];

    /// <summary>The season that began last; between two seasons it is the one that is over.</summary>
    public static FaceitSeason Current(DateTimeOffset now) => All.LastOrDefault(season => season.StartsAt <= now) ?? All[0];

    public static FaceitSeason? Before(FaceitSeason season) => All.LastOrDefault(other => other.Number < season.Number);

    /// <summary>
    /// Where a season's matches end. Between two seasons people play on without a season, so those matches are in neither;
    /// without a known end they count until the next one starts.
    /// </summary>
    public static DateTimeOffset Until(FaceitSeason season) =>
        season.EndsAt ?? All.FirstOrDefault(other => other.Number > season.Number)?.StartsAt ?? DateTimeOffset.MaxValue;

    public static bool Has(FaceitSeason season, DateTimeOffset at) => at >= season.StartsAt && at < Until(season);

    /// <summary>The Elo of a day is the last one read on it, so the first day has the Elo after the reset.</summary>
    public static bool Has(FaceitSeason season, DateOnly day) =>
        day >= DateOnly.FromDateTime(season.StartsAt.UtcDateTime) && (Until(season) == DateTimeOffset.MaxValue || day <= DateOnly.FromDateTime(Until(season).UtcDateTime));

    private static DateTimeOffset Utc(int year, int month, int day, int hour = 0, int minute = 0) => new(year, month, day, hour, minute, 0, TimeSpan.Zero);
}
