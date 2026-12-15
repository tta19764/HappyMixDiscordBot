namespace HappyMix.Application.Abstractions.Stats;

/// <summary>
/// A League of Legends card for one Riot account, from the Riot API: rank per queue, the last matches with the
/// person's line in each, and champion mastery.
/// </summary>
/// <param name="DataVersion">The Data Dragon version the champion and item pictures come from, like 14.24.1.</param>
public sealed record LolProfile(string Puuid, string RiotId, string Region, int? Level, int? IconId, string? DataVersion,
    IReadOnlyList<LolRank> Ranks, IReadOnlyList<LolMatch> Matches, IReadOnlyList<LolMastery> Mastery);

/// <param name="Queue">RANKED_SOLO_5x5 or RANKED_FLEX_SR.</param>
/// <param name="Tier">IRON … CHALLENGER.</param>
/// <param name="Division">I–IV; null for Master and above.</param>
public sealed record LolRank(string Queue, string Tier, string? Division, int Points, int Wins, int Losses, bool HotStreak = false);

/// <summary>One of the last matches, from the person's side.</summary>
/// <param name="QueueId">Riot's queue id: 420 ranked solo/duo, 440 ranked flex, 400 draft, 450 ARAM and so on.</param>
/// <param name="Champion">The champion's shown name, like Wukong.</param>
/// <param name="ChampionKey">The champion's picture name, like MonkeyKing.</param>
/// <param name="Cs">Minions and jungle monsters killed.</param>
/// <param name="Items">Item ids of the six item slots and the trinket; 0 for an empty slot.</param>
/// <param name="Position">TOP, JUNGLE, MIDDLE, BOTTOM or UTILITY, when Riot knows it.</param>
public sealed record LolMatch(string MatchId, DateTimeOffset StartedAt, int DurationSeconds, int QueueId, bool Won, string Champion, string ChampionKey,
    int Kills, int Deaths, int Assists, int Cs, int Vision, IReadOnlyList<int> Items, int Gold, int Damage, string? Position)
{
    /// <summary>The person's team: 100 (blue side) or 200 (red side).</summary>
    public int Team { get; init; }

    /// <summary>Every player of the match, team by team; empty for matches saved before players were kept.</summary>
    public IReadOnlyList<LolPlayer> Players { get; init; } = [];
}

/// <summary>One player's line in a match.</summary>
/// <param name="RiotId">Name#TAG, or the old summoner name; empty when Riot gives neither.</param>
/// <param name="Team">100 (blue side) or 200 (red side).</param>
public sealed record LolPlayer(string Puuid, string RiotId, string Champion, string ChampionKey, int Team, bool Won,
    int Kills, int Deaths, int Assists, int Cs, int Vision, IReadOnlyList<int> Items, int Gold, int Damage, string? Position);

public sealed record LolMastery(string Champion, string ChampionKey, int Level, int Points, DateTimeOffset? LastPlayed);

/// <summary>The Riot API: Riot IDs to accounts, and League of Legends cards.</summary>
public interface IRiotDirectory
{
    /// <summary>Whether a Riot API key is configured.</summary>
    bool Enabled { get; }

    /// <summary>The account with this Riot ID (its puuid and the name as Riot spells it), or why not.</summary>
    Task<StatsFetch<RiotIdentity>> FindAsync(string gameName, string tagLine, string region, CancellationToken cancellationToken);

    /// <param name="previous">The last card, whose matches aren't asked for again.</param>
    Task<StatsFetch<LolProfile>> GetLolAsync(string puuid, string region, LolProfile? previous, CancellationToken cancellationToken);

    /// <summary>
    /// How many of any player's latest <see cref="Stats.LolStats.AramWindow"/> matches were ARAM (two calls: their latest
    /// match ids and their latest ARAM ids), or null when Riot didn't answer.
    /// </summary>
    Task<int?> CountAramAsync(string puuid, string region, CancellationToken cancellationToken);
}

/// <summary>When a player of a saved match (not a linked account) was last checked for ARAM, and the answer.</summary>
public sealed record LolAramCheck(string Puuid, int AramGames, DateTimeOffset CheckedAt);

public sealed record RiotIdentity(string Puuid, string GameName, string TagLine);
