using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Abstractions.Esports;

/// <summary>A tournament a team plays in (or is listed for).</summary>
/// <param name="Status">"running" or "upcoming".</param>
/// <param name="Tier">PandaScore's tier: s, a, b, c or d.</param>
/// <param name="Prizepool">The prize as the provider writes it, like "1000000 United States Dollar".</param>
public sealed record EsportsTournament(long Id, string Name, string LeagueName, string? SerieName, DateTimeOffset? BeginAt, DateTimeOffset? EndAt,
    string Status, string? Tier, string? Prizepool, string? LeagueImageUrl, int Teams)
{
    /// <summary>Whether the provider has a playoff bracket for it.</summary>
    public bool HasBracket { get; init; }
}

/// <summary>A series of a bracket and the series it follows: their winners, or with <c>Loser</c> their losers.</summary>
public sealed record EsportsBracketMatch(EsportsMatch Match, IReadOnlyList<(long MatchId, bool Loser)> Previous);

/// <summary>A team's row in a group's table.</summary>
public sealed record EsportsStanding(int Rank, EsportsOpponent Team, int Wins, int Draws, int Losses, int MapsWon, int MapsLost);

/// <summary>A tournament's playoff bracket.</summary>
public sealed record EsportsBracket(EsportsTournament Tournament, IReadOnlyList<EsportsBracketMatch> Matches);

/// <summary>
/// One team's page: its last finished series (newest first) with their maps or games, its next series, and the
/// tournaments it is in. <see cref="MapDetails"/> is false when the provider's plan doesn't give per-map details
/// (CS2 map names and rounds), so only series scores and map winners are shown.
/// </summary>
public sealed record EsportsTeamHistory(EsportsTeam? Team, IReadOnlyList<EsportsMatch> Recent, IReadOnlyList<EsportsMatch> Upcoming,
    IReadOnlyList<EsportsTournament> Tournaments, bool MapDetails)
{
    /// <summary>The bracket of the team's running (else next) tournament that has one, when the provider has it.</summary>
    public EsportsBracket? Bracket { get; init; }
}

/// <summary>Past and coming series and tournaments of one esports team (PandaScore).</summary>
public interface IEsportsTeamHistory
{
    /// <summary>The teams a server follows in <paramref name="game"/>: its own choice, else the deployment's default teams.</summary>
    IReadOnlyList<long> FollowedTeams(Esport game, GuildEsportsPreferences preferences);

    /// <summary>The team's last <paramref name="count"/> finished series, its next series and its tournaments.</summary>
    Task<EsportsTeamHistory> GetAsync(Esport game, long teamId, int count, CancellationToken cancellationToken);

    /// <summary>A tournament's bracket, or null when it has none.</summary>
    Task<EsportsBracket?> GetBracketAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken);

    /// <summary>The game's running and coming tournaments, with the teams listed for each.</summary>
    Task<IReadOnlyList<(EsportsTournament Tournament, IReadOnlyList<long> Teams)>> GetTournamentsAsync(Esport game, CancellationToken cancellationToken);

    /// <summary>A group stage's table, the best team first; empty while its teams aren't known.</summary>
    Task<IReadOnlyList<EsportsStanding>> GetStandingsAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken);

    /// <summary>One series by its id, for settling bets; null when the provider doesn't know it.</summary>
    Task<EsportsMatch?> GetMatchAsync(Esport game, long matchId, CancellationToken cancellationToken);
}
