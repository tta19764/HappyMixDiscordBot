using HappyMix.Application.Guilds;

namespace HappyMix.Application.Plan;

/// <summary>What a stretch of a day is for. Where two overlap the later one here wins.</summary>
public enum HourKind
{
    /// <summary>A guess from the hours someone is usually in voice.</summary>
    Voice,
    Maybe,
    Free,
    DoNotDisturb
}

/// <summary>Minutes of one local day, 0 to 1440.</summary>
public sealed record HourSpan(int From, int To, HourKind Kind);

/// <summary>Days as sorted stretches that don't overlap.</summary>
public static class HourSpans
{
    public const int Day = 24 * 60;

    public static IReadOnlyList<HourSpan> Flatten(IEnumerable<HourSpan> spans)
    {
        var all = spans.Where(span => span.From < span.To).ToArray();
        var edges = all.SelectMany(span => new[] { span.From, span.To }).Distinct().Order().ToArray();
        var flat = new List<HourSpan>();
        for (int index = 1; index < edges.Length; index++)
        {
            var covering = all.Where(span => span.From <= edges[index - 1] && span.To >= edges[index]).ToArray();
            if (covering.Length == 0)
                continue;
            var kind = covering.Max(span => span.Kind);
            if (flat.Count > 0 && flat[^1].Kind == kind && flat[^1].To == edges[index - 1])
                flat[^1] = flat[^1] with { To = edges[index] };
            else
                flat.Add(new HourSpan(edges[index - 1], edges[index], kind));
        }
        return flat;
    }

    /// <summary>A board row as spans: do-not-disturb covers whatever else is at that time.</summary>
    public static IReadOnlyList<HourSpan> Of(BoardRow row)
    {
        static int Minutes(double hours) => (int)Math.Round(hours * 60);
        return Flatten(row.Ranges.Select(range => (range, Kind: range.Source == AvailabilitySource.Voice ? HourKind.Voice : range.Tentative ? HourKind.Maybe : HourKind.Free))
            .Concat(row.QuietRanges.Select(range => (range, Kind: HourKind.DoNotDisturb)))
            .Select(item => new HourSpan(Minutes(GroupAvailabilityBoard.StartHours(item.range)), Minutes(GroupAvailabilityBoard.EndHours(item.range)), item.Kind)));
    }

    /// <summary>The part of [start, end) on a local date; null when there is none.</summary>
    public static HourSpan? On(DateOnly date, DateTimeOffset start, DateTimeOffset end, HourKind kind, TimeZoneInfo zone)
    {
        DateTimeOffset from = LocalTimes.StartOfDay(date, zone), to = LocalTimes.StartOfDay(date.AddDays(1), zone);
        if (start >= to || end <= from)
            return null;
        int Minute(DateTimeOffset at) => (int)TimeZoneInfo.ConvertTime(at, zone).TimeOfDay.TotalMinutes;
        int first = start <= from ? 0 : Minute(start), last = end >= to ? Day : Minute(end);
        return first < last ? new HourSpan(first, last, kind) : null;
    }

    public static DateTimeOffset Instant(DateOnly date, int minute, TimeZoneInfo zone) => minute >= Day ? LocalTimes.StartOfDay(date.AddDays(1), zone)
        : LocalTimes.ToInstant(date.ToDateTime(TimeOnly.MinValue).AddMinutes(minute), zone);

    /// <summary>What is left of <paramref name="spans"/> outside <paramref name="cut"/>.</summary>
    public static IEnumerable<HourSpan> Without(IEnumerable<HourSpan> spans, IReadOnlyList<HourSpan> cut)
    {
        foreach (var span in spans)
        {
            int from = span.From;
            foreach (var hole in cut.Where(hole => hole.From < span.To && span.From < hole.To).OrderBy(hole => hole.From))
            {
                if (hole.From > from)
                    yield return span with { From = from, To = hole.From };
                from = Math.Max(from, hole.To);
            }
            if (from < span.To)
                yield return span with { From = from };
        }
    }

    /// <summary>
    /// A week of days as weekly ranges: a stretch until midnight and one that goes on after it become one range of the first day.
    /// </summary>
    public static IEnumerable<(DayOfWeek Day, TimeOnly Start, TimeOnly End, HourKind Kind)> Join(IReadOnlyDictionary<DayOfWeek, IReadOnlyList<HourSpan>> week)
    {
        static DayOfWeek Next(DayOfWeek day) => (DayOfWeek)(((int)day + 1) % 7);
        HourSpan? Tail(DayOfWeek day) => week.GetValueOrDefault(day)?.FirstOrDefault(span => span.To == Day && span.From > 0);
        HourSpan? Head(DayOfWeek day) => week.GetValueOrDefault(day)?.FirstOrDefault(span => span.From == 0 && span.To < Day);
        bool Joins(DayOfWeek day) => Tail(day) is { } tail && Head(Next(day)) is { } head && tail.Kind == head.Kind && head.To < tail.From;
        static TimeOnly Time(int minute) => TimeOnly.MinValue.AddMinutes(minute % Day);
        foreach (var (day, spans) in week)
            foreach (var span in spans)
            {
                if (span == Head(day) && Joins((DayOfWeek)(((int)day + 6) % 7)))
                    continue;
                int end = span == Tail(day) && Joins(day) ? Head(Next(day))!.To : span.To;
                yield return (day, Time(span.From), Time(end), span.Kind);
            }
    }
}
