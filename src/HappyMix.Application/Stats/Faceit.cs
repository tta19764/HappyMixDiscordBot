using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Abstractions.Utility;

namespace HappyMix.Application.Stats;

/// <summary>One player's games on one map; <see cref="WinRate"/> is null without games.</summary>
public sealed record TeamMapPlayer(string FaceitId, int Games, double? WinRate, double? KillDeath);

/// <summary>How a map suits a team.</summary>
/// <param name="Rating">The expected win rate in percent; see <see cref="Faceit.Rate"/>.</param>
/// <param name="Games">Everyone's games on it together.</param>
public sealed record TeamMap(string Id, string Name, double Rating, int Games, IReadOnlyList<TeamMapPlayer> Players);

public sealed record MapName(string Id, string Name);

/// <summary>The rules of the Faceit page: Elo by day, which maps suit a team, and match links.</summary>
public static partial class Faceit
{
    /// <summary>How long a member's daily Elo is kept: long enough to compare a season with the one before.</summary>
    public const int HistoryDays = 400;
    public const int TeamSize = 5;
    /// <summary>A map counts as much as this many games at the player's usual level, so a few lucky games don't decide.</summary>
    internal const int UsualGames = 20;
    /// <summary>How much less than usual a player is expected to win on a map they never play, in percent points.</summary>
    internal const double Unfamiliar = 5;

    /// <summary>
    /// The competitive pool since July 2026, used until someone opens a match: its vote lists the newest pool, which is
    /// remembered (<see cref="PoolKey"/>).
    /// </summary>
    public static readonly IReadOnlyList<MapName> StartPool = Maps(["Ancient", "Anubis", "Cache", "Dust2", "Inferno", "Mirage", "Nuke"]);
    public const string PoolKey = "faceit-map-pool";
    /// <summary>A shorter vote is of a tournament or a hub with its own maps.</summary>
    internal const int LeastPool = 7;

    /// <summary>
    /// Whether a match's vote has the maps played now: not an old match, and not a hub with maps of its own.
    /// </summary>
    public static bool IsNewPool(string status, IReadOnlyList<MapName> pool) => status is not ("FINISHED" or "CANCELLED" or "ABORTED" or "")
        && pool.Count >= LeastPool && pool.Count(map => StartPool.Any(known => known.Id == map.Id)) >= StartPool.Count - 3;

    /// <summary>The fresh card with the Elo of earlier days carried over: one point per day, the latest of the day wins.</summary>
    public static Cs2Profile WithEloHistory(Cs2Profile fresh, Cs2Profile? previous, DateOnly today)
    {
        // Another account's Elo says nothing about this one.
        var points = (previous?.FaceitId == fresh.FaceitId ? previous.EloHistory : [])
            // Days without a rank were once saved as 0.
            .Where(point => point.Elo > 0 && point.Day > today.AddDays(-HistoryDays) && point.Day < today).ToList();
        if (fresh.Elo is { } elo)
            points.Add(new EloPoint(today, elo));
        return fresh with { EloHistory = points.OrderBy(point => point.Day).ToArray() };
    }

    /// <summary>Elo won or lost in the last days, from the first saved day when there are fewer; null with one day only.</summary>
    public static int? EloChange(Cs2Profile profile, DateOnly today, int days)
    {
        var from = profile.EloHistory.LastOrDefault(point => point.Day <= today.AddDays(-days))
            ?? profile.EloHistory.FirstOrDefault(point => point.Day < today);
        return from is null || profile.Elo is not { } elo ? null : elo - from.Elo;
    }

    /// <summary>
    /// Every map of the pool, the best for the team first. A player's part is their win rate on the map, drawn towards a bit
    /// less than their usual win rate when they have few games there; the map gets the average of everyone.
    /// </summary>
    public static IReadOnlyList<TeamMap> Rate(IReadOnlyCollection<Cs2Profile> team, IReadOnlyList<MapName> pool) =>
        team.Count == 0 ? [] : pool.Select(map =>
        {
            var players = team.Select(player => (Player: player, On: player.Maps.Where(item => IdOf(item.Name) == map.Id).MaxBy(item => item.Matches))).ToArray();
            return new TeamMap(map.Id, map.Name, players.Average(item => Expected(item.Player, item.On)), players.Sum(item => item.On?.Matches ?? 0),
                players.Select(item => new TeamMapPlayer(item.Player.FaceitId, item.On?.Matches ?? 0, item.On?.WinRate, item.On?.KillDeath)).ToArray());
        }).OrderByDescending(map => map.Rating).ThenByDescending(map => map.Games).ToArray();

    /// <summary>How many maps at the top to pick, and as many at the bottom to ban: none when the numbers hardly differ.</summary>
    public static int Marked(IReadOnlyList<TeamMap> maps) => maps.Count >= 4 && maps.Max(map => map.Rating) - maps.Min(map => map.Rating) >= 1 ? 2 : 0;

    private static double Expected(Cs2Profile player, Cs2Map? map)
    {
        double usual = (player is { WinRate: { } rate, Matches: >= UsualGames } ? rate : 50) - Unfamiliar;
        return map is not { WinRate: { } won, Matches: > 0 } ? usual : (won * map.Matches + usual * UsualGames) / (map.Matches + UsualGames);
    }

    public static IReadOnlyList<MapName> Maps(IEnumerable<string> names) =>
        names.Select(name => (Id: IdOf(name), Name: name)).Where(map => map.Id.Length > 0).DistinctBy(map => map.Id).Select(map => new MapName(map.Id, NameOf(map.Name))).ToArray();

    /// <summary>"de_dust2", "Dust2" and "Dust II" are the same map.</summary>
    public static string IdOf(string map) => UtilityMaps.IdFor(Bare(map));

    /// <summary>A map as people write it: de_mirage is Mirage.</summary>
    public static string NameOf(string name) => UtilityMaps.Known.FirstOrDefault(map => map.Id == IdOf(name))?.Name
        ?? (Bare(name) is { Length: > 1 } bare ? char.ToUpperInvariant(bare[0]) + bare[1..] : name);

    private static string Bare(string map) => map.Length > 3 && map[2] == '_' ? map[3..] : map;

    /// <summary>The match id in a link to a FACEIT room or in the id itself; null when there's none.</summary>
    public static string? MatchIdOf(string? link) => link is not null && MatchId().Match(link) is { Success: true } found ? found.Value.ToLowerInvariant() : null;

    [GeneratedRegex(@"\b\d-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b", RegexOptions.IgnoreCase)]
    private static partial Regex MatchId();
}
