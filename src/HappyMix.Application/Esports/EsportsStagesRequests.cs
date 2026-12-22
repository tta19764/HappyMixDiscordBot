using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;
using MediatR;

namespace HappyMix.Application.Esports;

/// <summary>The tournaments the followed teams play in, each with its groups and playoffs.</summary>
public sealed record GetEsportsStagesQuery(ulong GuildId, Esport Game, string DefaultTimeZone) : IQuery<EsportsStages>;

/// <param name="Teams">The followed teams that play in it.</param>
/// <param name="Bracket">Set for playoffs.</param>
/// <param name="Table">Set for groups; empty, like the bracket, while nothing is known yet.</param>
/// <param name="Failed">The provider didn't answer for this stage.</param>
public sealed record EsportsStage(EsportsTournament Tournament, IReadOnlyList<long> Teams, EsportsBracket? Bracket, IReadOnlyList<EsportsStanding> Table, bool Failed);

/// <param name="Stages">The stages of one tournament come one after another, in the order they are played.</param>
/// <param name="Problem">Why nothing could be read; null when it was.</param>
public sealed record EsportsStages(IReadOnlyList<long> Followed, IReadOnlyList<EsportsStage> Stages, string? Problem = null)
{
    /// <summary>Each stage takes a request or two, and the provider allows 60 a minute.</summary>
    public const int Most = 12;
}

internal sealed class EsportsStagesHandler(IGuildSettingsStore settings, IEsportsTeamHistory history, ISender sender) : IQueryHandler<GetEsportsStagesQuery, EsportsStages>
{
    public async Task<Result<EsportsStages>> Handle(GetEsportsStagesQuery query, CancellationToken cancellationToken)
    {
        var saved = await settings.GetAsync(query.GuildId, cancellationToken);
        var followed = history.FollowedTeams(query.Game, saved?.Preferences ?? GuildEsportsPreferences.Default);
        if (followed.Count == 0)
            return Result.Success(new EsportsStages(followed, []));
        try
        {
            var all = await history.GetTournamentsAsync(query.Game, cancellationToken);
            // The provider's team lists can lag behind its schedule, so this week's series count too.
            var week = (await sender.Send(new GetEsportsWeekQuery(query.GuildId, query.DefaultTimeZone), cancellationToken)).Value.For(query.Game)
                .Where(match => match.TournamentId is not null).ToLookup(match => match.TournamentId!.Value);
            bool Plays((EsportsTournament Tournament, IReadOnlyList<long> Teams) item, long team) =>
                item.Teams.Contains(team) || week[item.Tournament.Id].Any(match => match.Opponents.Any(opponent => opponent.Id == team));
            var chosen = all.GroupBy(item => (item.Tournament.LeagueName, item.Tournament.SerieName))
                .Select(group => (Stages: group.OrderBy(item => item.Tournament.BeginAt ?? DateTimeOffset.MaxValue).ThenBy(item => item.Tournament.Name, StringComparer.Ordinal).ToArray(),
                    Own: group.Any(item => followed.Any(team => Plays(item, team)))))
                .Where(group => group.Own)
                .OrderBy(group => group.Stages.Any(item => item.Tournament.Status == "running") ? 0 : 1).ThenBy(group => group.Stages[0].Tournament.BeginAt ?? DateTimeOffset.MaxValue)
                .SelectMany(group => group.Stages).Take(EsportsStages.Most).ToArray();
            var stages = new List<EsportsStage>();
            foreach (var item in chosen)
                stages.Add(await StageAsync(item.Tournament, followed.Where(team => Plays(item, team)).ToArray(), followed, query.Game, cancellationToken));
            return Result.Success(new EsportsStages(followed, stages));
        }
        catch (Exception error) when (Unavailable(error, cancellationToken))
        {
            return Result.Success(new EsportsStages(followed, [], error.Message));
        }
    }

    private async Task<EsportsStage> StageAsync(EsportsTournament tournament, IReadOnlyList<long> teams, IReadOnlyList<long> followed, Esport game, CancellationToken cancellationToken)
    {
        try
        {
            var bracket = tournament.HasBracket ? await history.GetBracketAsync(tournament, game, cancellationToken) : null;
            var table = bracket is null && !tournament.HasBracket ? await history.GetStandingsAsync(tournament, game, cancellationToken) : [];
            var playing = (bracket?.Matches.SelectMany(item => item.Match.Opponents).Select(team => team.Id) ?? table.Select(row => row.Team.Id)).ToHashSet();
            return new EsportsStage(tournament, followed.Where(team => teams.Contains(team) || playing.Contains(team)).ToArray(), bracket, table, false);
        }
        catch (Exception error) when (Unavailable(error, cancellationToken))
        {
            return new EsportsStage(tournament, teams, null, [], true);
        }
    }

    private static bool Unavailable(Exception error, CancellationToken cancellationToken) => !cancellationToken.IsCancellationRequested
        && error is HttpRequestException or InvalidOperationException or TaskCanceledException or System.Text.Json.JsonException;
}

/// <summary>A group's table made from its series, for when the provider has none.</summary>
public static class GroupTable
{
    /// <summary>Most series won first, then the best difference of maps.</summary>
    public static IReadOnlyList<EsportsStanding> From(IReadOnlyCollection<EsportsMatch> matches) => matches.SelectMany(match => match.Opponents).DistinctBy(team => team.Id)
        .Select(team =>
        {
            var played = matches.Where(match => match.IsFinished && match.Opponents.Any(opponent => opponent.Id == team.Id)).ToArray();
            int won = played.Sum(match => match.Results.FirstOrDefault(result => result.TeamId == team.Id)?.Score ?? 0);
            int lost = played.Sum(match => match.Results.Where(result => result.TeamId != team.Id).Sum(result => result.Score));
            return new EsportsStanding(0, team, played.Count(match => match.WinnerId == team.Id), played.Count(match => match.WinnerId is null),
                played.Count(match => match.WinnerId is { } winner && winner != team.Id), won, lost);
        })
        .OrderByDescending(row => row.Wins).ThenBy(row => row.Losses).ThenByDescending(row => row.MapsWon - row.MapsLost).ThenBy(row => row.Team.Name, StringComparer.OrdinalIgnoreCase)
        .Select((row, index) => row with { Rank = index + 1 }).ToArray();
}
