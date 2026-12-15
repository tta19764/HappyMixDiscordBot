using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Guilds;

namespace HappyMix.Application.Activity;

/// <summary>
/// A member's voice habits over the last <see cref="VoiceHabits.Weeks"/> weeks, per hour of the week in UTC (cell =
/// day of week × 24 + hour): average weighted minutes a week, and the hours they're usually in voice.
/// </summary>
public sealed record VoicePattern(double[] Average, bool[] Usual, double Days, double Hours, bool Consistent)
{
    public static VoicePattern Empty { get; } = new(new double[VoiceHabits.Cells], new bool[VoiceHabits.Cells], 0, 0, false);
    public bool HasData => Hours > 0;
}

/// <summary>How a member's filled-in weekly hours compare with their voice habits (shares from 0 to 1).</summary>
public sealed record VoiceComparison(double Outside, double Unused, bool Differs);

/// <summary>
/// Rules of the voice heat map: how a minute in voice is weighed, when a pattern is consistent enough to show the whole
/// server, when it differs from the member's filled-in hours, and which hours to suggest instead.
/// </summary>
public static class VoiceHabits
{
    public const int Cells = 7 * 24;
    public const int Weeks = 8;
    /// <summary>Before showing a pattern server-wide: days of data, hours in voice, and how alike the last two weeks must be.</summary>
    public const int MinDays = 14;
    public const double MinHours = 5;
    public const double SimilarWeeks = 0.5;
    /// <summary>Average weighted minutes a week for an hour to count as "usually in voice".</summary>
    public const double UsualMinutes = 15;
    /// <summary>Differs when this share of voice time is outside the filled-in hours, or this share of those hours goes unused.</summary>
    public const double OutsideShare = 0.4;
    public const double UnusedShare = 0.8;
    public static readonly TimeSpan Window = TimeSpan.FromDays(7 * Weeks);
    /// <summary>A mute longer than this means the member stepped away: the whole muted stretch doesn't count.</summary>
    public static readonly TimeSpan MuteGrace = TimeSpan.FromMinutes(30);
    /// <summary>A dismissed suggestion (or one without an answer) is brought up again after this long.</summary>
    public static readonly TimeSpan AskAgainAfter = TimeSpan.FromDays(30);

    /// <summary>
    /// How much a minute in voice counts: fully with someone else unmuted, while playing a game or streaming; half when alone
    /// and quiet (maybe working); nothing when deafened, or when alone and quiet in hours the member marked as work.
    /// </summary>
    public static double Weight(bool deafened, bool withOthers, bool playing, bool streaming, bool workHour)
    {
        if (deafened)
            return 0;
        bool engaged = withOthers || playing || streaming;
        return engaged ? 1 : workHour ? 0 : 0.5;
    }

    public static DateTimeOffset HourOf(DateTimeOffset time)
    {
        var utc = time.ToUniversalTime();
        return new DateTimeOffset(utc.Year, utc.Month, utc.Day, utc.Hour, 0, 0, TimeSpan.Zero);
    }

    public static int Cell(DateTimeOffset time)
    {
        var utc = time.UtcDateTime;
        return (int)utc.DayOfWeek * 24 + utc.Hour;
    }

    public static VoicePattern Pattern(IEnumerable<VoiceMinutes> minutes, DateTimeOffset now)
    {
        var recent = minutes.Where(item => item.Hour > now - Window && item.Hour <= now && item.Minutes > 0).ToArray();
        if (recent.Length == 0)
            return VoicePattern.Empty;
        double days = (now - recent.Min(item => item.Hour)).TotalDays;
        int weeks = Math.Clamp((int)Math.Ceiling(days / 7), 1, Weeks);
        var sum = new double[Cells];
        var seen = Enumerable.Range(0, Cells).Select(_ => new HashSet<int>()).ToArray();
        foreach (var item in recent)
        {
            int cell = Cell(item.Hour);
            sum[cell] += item.Minutes;
            seen[cell].Add((int)((now - item.Hour).TotalDays / 7));
        }
        var average = sum.Select(total => total / weeks).ToArray();
        int needSeen = Math.Max(2, (int)Math.Ceiling(weeks * 0.4));
        var usual = Enumerable.Range(0, Cells).Select(cell => average[cell] >= UsualMinutes && seen[cell].Count >= needSeen).ToArray();
        double hours = recent.Sum(item => item.Minutes) / 60;
        bool consistent = days >= MinDays && hours >= MinHours && Similar(recent, now);
        return new VoicePattern(average, usual, days, hours, consistent);
    }

    /// <summary>The last two weeks look alike: most busy hours of the quieter week (give or take an hour) are busy in the other.</summary>
    internal static bool Similar(IReadOnlyCollection<VoiceMinutes> minutes, DateTimeOffset now)
    {
        HashSet<int> Busy(int week) => minutes.Where(item => (int)((now - item.Hour).TotalDays / 7) == week)
            .GroupBy(item => Cell(item.Hour)).Where(cell => cell.Sum(item => item.Minutes) >= UsualMinutes).Select(cell => cell.Key).ToHashSet();
        var last = Busy(0);
        var before = Busy(1);
        if (last.Count == 0 || before.Count == 0)
            return false;
        var (small, large) = last.Count <= before.Count ? (last, before) : (before, last);
        int matched = small.Count(cell => large.Contains(cell) || large.Contains((cell + 1) % Cells) || large.Contains((cell + Cells - 1) % Cells));
        return matched >= SimilarWeeks * small.Count;
    }

    /// <summary>The start of each UTC cell in the current week, so time zones convert with today's offsets.</summary>
    private static DateTimeOffset CellStart(int cell, DateTimeOffset now)
    {
        var utc = now.UtcDateTime.Date;
        var week = new DateTimeOffset(utc.AddDays(-(int)utc.DayOfWeek), TimeSpan.Zero);
        return week.AddHours(cell);
    }

    /// <summary>Average weighted minutes a week by local day of week (Sunday first) and hour.</summary>
    public static double[][] Local(VoicePattern pattern, TimeZoneInfo zone, DateTimeOffset now) =>
        LocalGrid(cell => pattern.Average[cell], zone, now, (total, value) => total + value);

    public static bool[][] LocalUsual(VoicePattern pattern, TimeZoneInfo zone, DateTimeOffset now) =>
        LocalGrid(cell => pattern.Usual[cell], zone, now, (any, value) => any || value);

    private static T[][] LocalGrid<T>(Func<int, T> value, TimeZoneInfo zone, DateTimeOffset now, Func<T, T, T> add)
    {
        var grid = Enumerable.Range(0, 7).Select(_ => new T[24]).ToArray();
        for (int cell = 0; cell < Cells; cell++)
        {
            var local = TimeZoneInfo.ConvertTime(CellStart(cell, now), zone);
            grid[(int)local.DayOfWeek][local.Hour] = add(grid[(int)local.DayOfWeek][local.Hour], value(cell));
        }
        return grid;
    }

    /// <summary>The stretches between two times that fall in the member's usual voice hours.</summary>
    public static IEnumerable<(DateTimeOffset Start, DateTimeOffset End)> UsualBetween(VoicePattern pattern, DateTimeOffset from, DateTimeOffset to)
    {
        DateTimeOffset? start = null;
        for (var hour = HourOf(from); hour < to; hour = hour.AddHours(1))
        {
            if (pattern.Usual[Cell(hour)])
                start ??= hour;
            else if (start is { } open)
            {
                yield return (open, hour);
                start = null;
            }
        }
        if (start is { } last)
            yield return (last, to);
    }

    /// <summary>Whether a time falls in any of the weekly ranges.</summary>
    public static bool Covered(IEnumerable<WeeklyAvailability> weekly, DateTimeOffset time) =>
        weekly.Any(range => WeeklyOccurrences.ForDate(range, DateOnly.FromDateTime(time.UtcDateTime)).Any(occurrence => occurrence.Start <= time && time < occurrence.End));

    public static bool InWorkHours(IEnumerable<VoiceWorkHours> hours, DateTimeOffset time) =>
        Covered(hours.Select(item => new WeeklyAvailability(item.Day, item.Start, item.End, item.TimeZone)), time);

    /// <summary>Null without a consistent pattern or without filled-in weekly hours.</summary>
    public static VoiceComparison? Compare(VoicePattern pattern, IReadOnlyList<WeeklyAvailability> weekly, DateTimeOffset now)
    {
        if (!pattern.Consistent || weekly.Count == 0)
            return null;
        double total = 0, outside = 0;
        int stated = 0, unused = 0;
        for (int cell = 0; cell < Cells; cell++)
        {
            bool covered = Covered(weekly, CellStart(cell, now).AddMinutes(30));
            total += pattern.Average[cell];
            if (!covered)
                outside += pattern.Average[cell];
            else
            {
                stated++;
                if (pattern.Average[cell] < 2)
                    unused++;
            }
        }
        double outsideShare = total == 0 ? 0 : outside / total;
        double unusedShare = stated == 0 ? 0 : (double)unused / stated;
        return new VoiceComparison(outsideShare, unusedShare, outsideShare > OutsideShare || (stated >= 3 && unusedShare > UnusedShare));
    }

    /// <summary>Weekly hours from the usual voice hours, in the member's time zone: one range per run of hours on a day.</summary>
    public static IReadOnlyList<WeeklyAvailability> Suggest(VoicePattern pattern, TimeZoneInfo zone, string zoneId, DateTimeOffset now)
    {
        var usual = LocalUsual(pattern, zone, now);
        var ranges = new List<WeeklyAvailability>();
        for (int day = 0; day < 7; day++)
            for (int hour = 0; hour < 24; hour++)
            {
                if (!usual[day][hour])
                    continue;
                int end = hour;
                while (end < 24 && usual[day][end])
                    end++;
                ranges.Add(new WeeklyAvailability((DayOfWeek)day, new TimeOnly(hour, 0), end == 24 ? TimeOnly.MinValue : new TimeOnly(end, 0), zoneId));
                hour = end;
            }
        return ranges;
    }

    /// <summary>A bell notice goes out the first time, then again only after <see cref="AskAgainAfter"/> since the last one or the last answer.</summary>
    public static bool ShouldNotify(VoiceSuggestion? last, DateTimeOffset now) =>
        last is null || now - (last.DismissedAt is { } dismissed && dismissed > last.SuggestedAt ? dismissed : last.SuggestedAt) >= AskAgainAfter;

    /// <summary>The suggestion card shows while the hours differ, unless the member answered it in the last <see cref="AskAgainAfter"/>.</summary>
    public static bool ShowSuggestion(VoiceComparison? comparison, VoiceSuggestion? last, DateTimeOffset now) =>
        comparison is { Differs: true } && (last?.DismissedAt is not { } dismissed || now - dismissed >= AskAgainAfter);
}
