using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Coins;
using HappyMix.Application.Esports;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

public enum SeriesState { Scheduled, Live, Finished, Canceled }

/// <param name="Score">Maps or games won; null before the series starts.</param>
public sealed record SeriesTeam(long Id, string Name, string? Acronym, string? ImageUrl, int? Score);

/// <param name="Name">The map; null for Dota 2, or when the provider doesn't tell.</param>
/// <param name="Rounds">Rounds won, in the order of the teams; empty when not told.</param>
public sealed record SeriesMap(int Number, string? Name, bool Live, long? WinnerId, IReadOnlyList<int> Rounds, int? Seconds);

/// <param name="Staked">Everyone's coins on the team; without those at bookmakers' coefficients when the winners share the coins.</param>
/// <param name="Pays">What each coin on it pays back if it wins: the bookmakers' coefficient, or how things stand (null while nobody backed it).</param>
/// <param name="Mine">One's own coins on it.</param>
public sealed record TeamStake(long TeamId, long Staked, decimal? Pays, long Mine);

/// <param name="Open">Whether a bet can be placed now.</param>
/// <param name="Left">At bookmakers' coefficients: how many more coins one may stake on the series. Null when the winners share what was staked.</param>
/// <param name="NoCoefficient">The server bets at bookmakers' coefficients, but they have none for this series (yet), so the winners share the coins.</param>
public sealed record SeriesBets(bool Open, IReadOnlyList<TeamStake> Teams, long? Left, bool NoCoefficient);

/// <param name="Stage">Like "Semifinal"; null when the provider doesn't tell.</param>
/// <param name="Bets">Null when nobody bet and nobody can, or when the server has no coins.</param>
public sealed record EsportsSeries(long Id, SeriesState State, string League, string? Season, string Tournament, string? Stage, string? Tier,
    DateTimeOffset? Start, DateTimeOffset? End, int? BestOf, IReadOnlyList<SeriesTeam> Teams, long? WinnerId, IReadOnlyList<SeriesMap> Maps,
    IReadOnlyList<string> Streams, SeriesBets? Bets, string? LeagueImageUrl);

/// <param name="Balance">One's coins; null when the server has none.</param>
/// <param name="Failed">The schedule couldn't be read.</param>
/// <param name="Reason">Why, for administrators.</param>
public sealed record EsportsWeekPage(DateOnly Start, DateOnly End, IReadOnlyList<EsportsSeries> Series, long? Balance, bool Failed, string? Reason);

public sealed record FollowedTeam(long Id, string Name, string? Acronym, string? Location, string? ImageUrl);

/// <param name="Live">Running now; otherwise it is still to come.</param>
public sealed record TeamTournament(long Id, string Name, string League, string? Season, string? ImageUrl, bool Live, DateTimeOffset? Start, DateTimeOffset? End,
    string? Tier, string? Prize, int Teams);

/// <param name="After">The series whose winners, or losers, play in this one.</param>
public sealed record BracketSeries(EsportsSeries Series, IReadOnlyList<BracketLink> After);

public sealed record BracketLink(long SeriesId, bool Loser);

/// <param name="Title">Null for "round N".</param>
public sealed record BracketRound(string? Title, int Number, IReadOnlyList<BracketSeries> Series);

/// <param name="Kind">upper, lower, final or third.</param>
public sealed record BracketPart(string Kind, IReadOnlyList<BracketRound> Rounds);

/// <param name="Draws">Always 0 where series can't end in a draw.</param>
public sealed record GroupRow(int Rank, SeriesTeam Team, int Wins, int Draws, int Losses, int MapsWon, int MapsLost);

/// <param name="Name">Like "Group A" or "Playoffs".</param>
/// <param name="Teams">The followed teams in it.</param>
/// <param name="Playoffs">Whether it is a bracket; its parts, or a group's table, are empty while the teams aren't known.</param>
public sealed record TournamentStage(long Id, string Name, bool Live, DateTimeOffset? Start, DateTimeOffset? End, IReadOnlyList<long> Teams, bool Playoffs,
    IReadOnlyList<BracketPart> Bracket, IReadOnlyList<GroupRow> Table, bool Failed);

/// <param name="Teams">The followed teams in any of its stages.</param>
public sealed record TournamentStages(string Name, string? Season, string? ImageUrl, bool Live, IReadOnlyList<long> Teams, IReadOnlyList<TournamentStage> Stages);

public sealed record EsportsStagesPage(IReadOnlyList<TournamentStages> Tournaments, bool Follows, long? Balance, bool Failed, string? Reason);

/// <param name="Selected">The team the rest is about; null when the server follows none.</param>
/// <param name="Recent">Finished series, the newest first.</param>
/// <param name="MapDetails">False when the provider doesn't give map names and rounds.</param>
public sealed record EsportsTeams(IReadOnlyList<FollowedTeam> Followed, long? Selected, IReadOnlyList<EsportsSeries> Recent, IReadOnlyList<EsportsSeries> Upcoming,
    IReadOnlyList<TeamTournament> Tournaments, bool MapDetails, long? Balance, bool Failed, string? Reason);

public sealed record BetInput(long SeriesId, long TeamId, [Range(1, CoinRules.MaxBet)] long Amount, decimal? Pays = null);

/// <summary>The followed teams' series, results and brackets, and bets on them.</summary>
[Route("api/v1/servers/{guildId}/esports/{game}")]
[ServerMember]
public sealed class EsportsController(ISender sender, ICoinStore coins, IEsportsTeamHistory history, TimeProvider clock) : ApiController
{
    private static readonly ErrorDescriptor Closed = new("Coins.BetsClosed", "Coins_BetsClosed");

    [HttpGet("week", Name = "getEsportsWeek")]
    public async Task<ActionResult<EsportsWeekPage>> Week(ulong guildId, string game, CancellationToken cancellationToken)
    {
        if (Game(game) is not { } chosen)
            return NotFound();
        var week = (await sender.Send(new GetEsportsWeekQuery(guildId, Host.DefaultTimeZone), cancellationToken)).Value;
        var stakes = await StakesAsync(guildId, chosen, cancellationToken);
        return new EsportsWeekPage(week.Start, week.End, week.For(chosen).OrderBy(match => match.BeginAt ?? DateTimeOffset.MaxValue).Select(stakes.Series).ToArray(),
            stakes.Balance, week.Problem is not null, Member.Administrator ? week.Problem : null);
    }

    /// <summary>One followed team: the first one unless another is asked for.</summary>
    [HttpGet("teams", Name = "getEsportsTeams")]
    public async Task<ActionResult<EsportsTeams>> Teams(ulong guildId, string game, CancellationToken cancellationToken, long? team = null)
    {
        if (Game(game) is not { } chosen)
            return NotFound();
        var page = (await sender.Send(new GetEsportsTeamPageQuery(guildId, chosen, team), cancellationToken)).Value;
        var stakes = await StakesAsync(guildId, chosen, cancellationToken);
        var data = page.History;
        return new EsportsTeams(page.Followed.Select(item => new FollowedTeam(item.Id, item.Name, item.Acronym, item.Location, item.ImageUrl)).ToArray(), page.Selected,
            (data?.Recent ?? []).Select(stakes.Series).ToArray(), (data?.Upcoming ?? []).Select(stakes.Series).ToArray(),
            (data?.Tournaments ?? []).Select(item => new TeamTournament(item.Id, item.Name, item.LeagueName, item.SerieName, item.LeagueImageUrl, item.Status == "running",
                item.BeginAt, item.EndAt, item.Tier, item.Prizepool, item.Teams)).ToArray(),
            data?.MapDetails ?? true, stakes.Balance, page.Problem is not null,
            Member.Administrator ? page.Problem : null);
    }

    /// <summary>The tournaments followed teams play in: every group's table and the whole playoffs.</summary>
    [HttpGet("stages", Name = "getEsportsStages")]
    public async Task<ActionResult<EsportsStagesPage>> Stages(ulong guildId, string game, CancellationToken cancellationToken)
    {
        if (Game(game) is not { } chosen)
            return NotFound();
        var page = (await sender.Send(new GetEsportsStagesQuery(guildId, chosen, Host.DefaultTimeZone), cancellationToken)).Value;
        var stakes = await StakesAsync(guildId, chosen, cancellationToken);
        return new EsportsStagesPage(page.Stages.GroupBy(stage => (stage.Tournament.LeagueName, stage.Tournament.SerieName)).Select(group => new TournamentStages(group.Key.LeagueName, group.Key.SerieName,
                group.Select(stage => stage.Tournament.LeagueImageUrl).FirstOrDefault(url => url is not null), group.Any(Running), group.SelectMany(stage => stage.Teams).Distinct().ToArray(),
                group.Select(stage => new TournamentStage(stage.Tournament.Id, stage.Tournament.Name, Running(stage), stage.Tournament.BeginAt, stage.Tournament.EndAt, stage.Teams,
                    stage.Tournament.HasBracket, stage.Bracket is { Matches.Count: > 0 } bracket ? Bracket(bracket, stakes) : [],
                    stage.Table.Select(row => new GroupRow(row.Rank, new SeriesTeam(row.Team.Id, row.Team.Name, row.Team.Acronym, row.Team.ImageUrl, null), row.Wins, row.Draws, row.Losses, row.MapsWon, row.MapsLost)).ToArray(),
                    stage.Failed)).ToArray())).ToArray(),
            page.Followed.Count > 0, stakes.Balance, page.Problem is not null, Member.Administrator ? page.Problem : null);

        // The list of running tournaments is up to an hour old.
        bool Running(EsportsStage stage) => stage.Tournament.Status == "running" && !(stage.Tournament.EndAt < clock.GetUtcNow());
    }

    /// <summary>Bets coins on a team of a series that hasn't started.</summary>
    [HttpPost("bets", Name = "placeBet")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Bet(ulong guildId, string game, BetInput input, CancellationToken cancellationToken)
    {
        if (Game(game) is not { } chosen)
            return NotFound();
        var week = (await sender.Send(new GetEsportsWeekQuery(guildId, Host.DefaultTimeZone), cancellationToken)).Value;
        var series = week.For(chosen).FirstOrDefault(match => match.Id == input.SeriesId);
        try
        {
            series ??= await history.GetMatchAsync(chosen, input.SeriesId, cancellationToken);
        }
        catch (Exception error) when (error is HttpRequestException or InvalidOperationException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            return Refused(new ErrorDescriptor("Esports.Unavailable", "Esports_WeekProblem"));
        }
        if (series is null)
            return Refused(Closed);
        return await sender.Send(new PlaceBetCommand(guildId, UserId, series, input.TeamId, input.Amount, input.Pays), cancellationToken) is { IsFailure: true } refused
            ? Refused(refused.Error) : NoContent();
    }

    private static Esport? Game(string slug) => slug switch { "cs2" => Esport.CounterStrike2, "dota-2" => Esport.Dota2, _ => null };

    private async Task<Stakes> StakesAsync(ulong guildId, Esport game, CancellationToken cancellationToken)
    {
        var settings = await coins.GetSettingsAsync(guildId, cancellationToken);
        if (!settings.Enabled)
            return new Stakes(null, null, [], false, 0, UserId, clock.GetUtcNow());
        var bets = (await sender.Send(new GetBetsQuery(guildId), cancellationToken)).Value.Where(bet => bet.Game == (int)game).ToLookup(bet => bet.MatchId);
        return new Stakes(await coins.BalanceAsync(guildId, UserId, cancellationToken), bets,
            (await sender.Send(new GetBookmakerLinesQuery(guildId, game), cancellationToken)).Value, settings.Odds == OddsFrom.Bookmakers, settings.MaxBookmakerBet, UserId, clock.GetUtcNow());
    }

    private static BracketPart[] Bracket(EsportsBracket bracket, Stakes stakes)
    {
        var after = bracket.Matches.GroupBy(item => item.Match.Id).ToDictionary(group => group.Key,
            group => (IReadOnlyList<BracketLink>)group.First().Previous.Select(link => new BracketLink(link.MatchId, link.Loser)).ToArray());
        return BracketLayout.Build(bracket).Select(part => new BracketPart(part.Kind, part.Columns.Select(column => new BracketRound(column.Title, column.Round + 1,
                column.Matches.Select(match => new BracketSeries(stakes.Series(match), after[match.Id])).ToArray())).ToArray())).ToArray();
    }

    /// <summary>Turns the provider's series into the page's, with what is staked on them.</summary>
    private sealed record Stakes(long? Balance, ILookup<long, CoinBet>? Bets, IReadOnlyList<BookmakerLine> Lines, bool AtBookmakers, int MaxBookmakerBet, ulong Me, DateTimeOffset Now)
    {
        public EsportsSeries Series(EsportsMatch match)
        {
            var state = match.IsRunning ? SeriesState.Live : match.IsFinished ? SeriesState.Finished : match.IsScheduled ? SeriesState.Scheduled : SeriesState.Canceled;
            bool played = state is SeriesState.Live or SeriesState.Finished;
            return new EsportsSeries(match.Id, state, match.LeagueName, match.SerieName, match.TournamentName, BracketLayout.Stage(match.Name), match.Tier, match.BeginAt, match.EndAt, match.BestOf,
                match.Opponents.Select(team => new SeriesTeam(team.Id, team.Name, team.Acronym, team.ImageUrl,
                    played ? match.Results.FirstOrDefault(result => result.TeamId == team.Id)?.Score ?? 0 : null)).ToArray(),
                match.WinnerId, match.Games.Where(map => map.HasResult || Running(map)).OrderBy(map => map.Position).Select(map => new SeriesMap(map.Position, map.Map, !map.HasResult,
                    map.HasResult ? map.WinnerId : null,
                    map.Rounds.Count == 0 ? [] : match.Opponents.Select(team => map.Rounds.FirstOrDefault(round => round.TeamId == team.Id)?.Score ?? 0).ToArray(), map.LengthSeconds)).ToArray(),
                (match.StreamUrls ?? []).Where(url => Uri.TryCreate(url, UriKind.Absolute, out var address) && address.Scheme == Uri.UriSchemeHttps).ToArray(), BetsOn(match), match.LeagueImageUrl);
        }

        private static bool Running(EsportsGame map) => string.Equals(map.Status, "running", StringComparison.OrdinalIgnoreCase);

        private SeriesBets? BetsOn(EsportsMatch match)
        {
            if (Bets is null || match.Opponents.Count != 2)
                return null;
            var placed = Bets[match.Id].ToArray();
            bool open = match.IsScheduled && match.BeginAt is { } start && start - CoinRules.BetsClose > Now;
            if (!open && placed.Length == 0)
                return null;
            var pays = open ? BookmakerLines.Find(Lines, match) : null;
            // While the winners share the coins, bets at a coefficient of their own don't count.
            var counted = open && pays is null ? placed.Where(bet => bet.Pays is null).ToArray() : placed;
            return new SeriesBets(open, match.Opponents.Select(team => new TeamStake(team.Id, counted.Where(bet => bet.TeamId == team.Id).Sum(bet => bet.Amount),
                pays?[team.Id] ?? CoinRules.Odds(counted, team.Id), placed.Where(bet => bet.TeamId == team.Id && bet.UserId == Me).Sum(bet => bet.Amount))).ToArray(),
                pays is null ? null : Math.Max(0, MaxBookmakerBet - placed.Where(bet => bet.UserId == Me && bet.Pays is not null).Sum(bet => bet.Amount)), open && AtBookmakers && pays is null);
        }
    }
}
