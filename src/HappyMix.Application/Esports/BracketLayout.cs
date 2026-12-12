using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Esports;

/// <summary>One round of a bracket: its title from the series' names ("Upper bracket semifinal"), or null for "round N".</summary>
public sealed record BracketColumn(string? Title, int Round, IReadOnlyList<EsportsMatch> Matches);

/// <summary>A part of a bracket: "upper", "lower", "final" or "third" (the third place match), with its rounds left to right.</summary>
public sealed record BracketSection(string Kind, IReadOnlyList<BracketColumn> Columns);

/// <summary>
/// Lays a bracket out in rounds. A series' round is one more than the latest series it follows. Its part comes from its
/// name ("Lower bracket round 2: …", "Grand final: …") or, without such a name, from what it follows: series fed by
/// losers are the lower bracket, and the last series fed from both parts is the grand final. Within a round, series are
/// in the order of the series they follow, so each sits between the two that feed it.
/// </summary>
public static partial class BracketLayout
{
    public static IReadOnlyList<BracketSection> Build(EsportsBracket bracket)
    {
        var byId = bracket.Matches.GroupBy(item => item.Match.Id).ToDictionary(group => group.Key, group => group.First());
        var rounds = new Dictionary<long, int>();
        int Round(long id, int guard)
        {
            if (rounds.TryGetValue(id, out int known))
                return known;
            if (guard > byId.Count)
                return 0;
            var before = byId[id].Previous.Where(link => byId.ContainsKey(link.MatchId)).ToArray();
            int round = before.Length == 0 ? 0 : before.Max(link => Round(link.MatchId, guard + 1)) + 1;
            rounds[id] = round;
            return round;
        }
        foreach (long id in byId.Keys)
            Round(id, 0);

        var lower = new HashSet<long>();
        foreach (var item in byId.Values.OrderBy(item => rounds[item.Match.Id]))
            if (item.Previous.Any(link => link.Loser || lower.Contains(link.MatchId)))
                lower.Add(item.Match.Id);
        string Kind(EsportsBracketMatch item)
        {
            if (Stage(item.Match.Name) is { } stage)
            {
                if (stage.Contains("3rd place", StringComparison.OrdinalIgnoreCase) || stage.Contains("third place", StringComparison.OrdinalIgnoreCase)
                    || stage.Contains("bronze", StringComparison.OrdinalIgnoreCase))
                    return "third";
                if (stage.Contains("grand final", StringComparison.OrdinalIgnoreCase))
                    return "final";
                if (stage.StartsWith("lower", StringComparison.OrdinalIgnoreCase) || stage.StartsWith("loser", StringComparison.OrdinalIgnoreCase))
                    return "lower";
                if (stage.StartsWith("upper", StringComparison.OrdinalIgnoreCase) || stage.StartsWith("winner", StringComparison.OrdinalIgnoreCase))
                    return "upper";
            }
            bool fedByBoth = item.Previous.Any(link => lower.Contains(link.MatchId)) && item.Previous.Any(link => byId.ContainsKey(link.MatchId) && !lower.Contains(link.MatchId));
            return fedByBoth ? "final" : lower.Contains(item.Match.Id) ? "lower" : "upper";
        }

        // Where each series sits top to bottom: walking back from the last series through the winners that feed it, the
        // first series get places in turn and every later one sits at the middle of its feeders.
        var kinds = byId.Values.ToDictionary(item => item.Match.Id, Kind);
        var place = new Dictionary<long, double>();
        int next = 0;
        double Place(long id, int guard)
        {
            if (place.TryGetValue(id, out double known))
                return known;
            var feeders = guard > byId.Count ? [] : byId[id].Previous.Where(link => !link.Loser && byId.ContainsKey(link.MatchId)).Select(link => link.MatchId).ToArray();
            double value = feeders.Length == 0 ? next++ : feeders.Select(feeder => Place(feeder, guard + 1)).Average();
            place[id] = value;
            return value;
        }
        foreach (var item in byId.Values.OrderBy(item => kinds[item.Match.Id] switch { "final" => 0, "upper" => 1, "lower" => 2, _ => 3 })
                     .ThenByDescending(item => rounds[item.Match.Id]).ThenBy(item => item.Match.BeginAt ?? DateTimeOffset.MaxValue))
            Place(item.Match.Id, 0);

        return byId.Values.GroupBy(item => kinds[item.Match.Id])
            .OrderBy(group => group.Key switch { "upper" => 0, "lower" => 1, "final" => 2, _ => 3 })
            .Select(group => new BracketSection(group.Key, group
                .GroupBy(item => Stage(item.Match.Name) ?? $"#{rounds[item.Match.Id]}")
                .Select(column => new BracketColumn(column.Key.StartsWith('#') ? null : column.Key, column.Min(item => rounds[item.Match.Id]),
                    column.Select(item => item.Match).OrderBy(match => place[match.Id]).ThenBy(match => match.BeginAt ?? DateTimeOffset.MaxValue)
                        .ThenBy(match => match.Id).ToArray()))
                .OrderBy(column => column.Round).ThenBy(column => column.Matches[0].BeginAt ?? DateTimeOffset.MaxValue)
                .ToArray()))
            .ToArray();
    }

    /// <summary>"Upper bracket semifinal" from "Upper bracket semifinal 2: NAVI vs FaZe"; null when the name has no stage.</summary>
    public static string? Stage(string name)
    {
        int colon = name.IndexOf(':', StringComparison.Ordinal);
        return colon <= 0 ? null : TrailingNumber().Replace(name[..colon].Trim(), "") is { Length: > 0 } stage ? stage : null;
    }

    [GeneratedRegex(@"\s+\d+$")]
    private static partial Regex TrailingNumber();
}
