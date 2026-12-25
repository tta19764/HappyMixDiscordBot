namespace HappyMix.Application.Abstractions.Stats;

/// <summary>What strong combos are ordered by: how likely they win, how much better the heroes do together than apart, or their lane.</summary>
/// <summary>Strength is careful with few games; WinRate is the number as shown.</summary>
public enum ComboSort { Strength, Synergy, Lane, WinRate, Games }

/// <param name="Roles">Games of the hero at positions 1 to 5.</param>
public sealed record PairHero(int HeroId, string Name, string? Image, IReadOnlyList<int> Roles);

/// <summary>Two heroes of one team, <paramref name="One"/> having the lower id.</summary>
/// <param name="Lanes">Games in which the two shared a lane; they won it in <paramref name="LaneWins"/> and lost it in <paramref name="LaneLosses"/>.</param>
public sealed record HeroPair(int One, int Other, int Games, int Wins, int Lanes, int LaneWins, int LaneLosses);

/// <summary>Every pair of heroes that played together, from STRATZ's last full weeks.</summary>
public sealed record HeroPairs(DateTimeOffset Since, DateTimeOffset FetchedAt, IReadOnlyList<PairHero> Heroes, IReadOnlyList<HeroPair> Pairs)
{
    /// <summary>Ten players make ten pairs in each of two teams.</summary>
    public long Matches => Pairs.Sum(pair => (long)pair.Games) / 20;
}
