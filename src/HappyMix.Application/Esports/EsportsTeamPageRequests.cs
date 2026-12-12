using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;

namespace HappyMix.Application.Esports;

/// <summary>
/// The esports page of one game in a server: the teams it follows, and for the chosen one (the first when none is
/// chosen or the choice isn't followed) its last series with maps, its next series and its tournaments.
/// </summary>
public sealed record GetEsportsTeamPageQuery(ulong GuildId, Esport Game, long? TeamId) : IQuery<EsportsTeamPage>;

/// <param name="Problem">Why the team's data couldn't be read (the provider failed or no token is set); null when it was.</param>
public sealed record EsportsTeamPage(Esport Game, IReadOnlyList<EsportsTeam> Followed, long? Selected, EsportsTeamHistory? History,
    string? Problem = null)
{
    /// <summary>How many finished series are shown.</summary>
    public const int RecentCount = 10;
}

internal sealed class EsportsTeamPageHandler(IGuildSettingsStore settings, IEsportsTeamHistory history, IEsportsTeamDirectory directory)
    : IQueryHandler<GetEsportsTeamPageQuery, EsportsTeamPage>
{
    public async Task<Result<EsportsTeamPage>> Handle(GetEsportsTeamPageQuery query, CancellationToken cancellationToken)
    {
        var saved = await settings.GetAsync(query.GuildId, cancellationToken);
        var ids = history.FollowedTeams(query.Game, saved?.Preferences ?? GuildEsportsPreferences.Default);
        if (ids.Count == 0)
            return Result.Success(new EsportsTeamPage(query.Game, [], null, null));

        IReadOnlyList<EsportsTeam> named;
        try
        {
            var found = (await directory.GetAsync(ids.ToArray(), cancellationToken)).ToDictionary(team => team.Id);
            named = ids.Select(id => found.GetValueOrDefault(id) ?? new EsportsTeam(id, $"#{id}", null, null, null)).ToArray();
        }
        catch (Exception error) when (Unavailable(error, cancellationToken))
        {
            named = ids.Select(id => new EsportsTeam(id, $"#{id}", null, null, null)).ToArray();
        }

        long selected = query.TeamId is { } chosen && ids.Contains(chosen) ? chosen : ids[0];
        try
        {
            var data = await history.GetAsync(query.Game, selected, EsportsTeamPage.RecentCount, cancellationToken);
            return Result.Success(new EsportsTeamPage(query.Game, named, selected, data with { Bracket = await BracketAsync(query.Game, data, cancellationToken) }));
        }
        catch (Exception error) when (Unavailable(error, cancellationToken))
        {
            return Result.Success(new EsportsTeamPage(query.Game, named, selected, null, error.Message));
        }
    }

    /// <summary>The bracket of the team's running (else next) tournament that has one; a bracket that can't be read is left out.</summary>
    private async Task<EsportsBracket?> BracketAsync(Esport game, EsportsTeamHistory data, CancellationToken cancellationToken)
    {
        if (data.Tournaments.FirstOrDefault(tournament => tournament.HasBracket) is not { } tournament)
            return null;
        try
        {
            return await history.GetBracketAsync(tournament, game, cancellationToken);
        }
        catch (Exception error) when (Unavailable(error, cancellationToken))
        {
            return null;
        }
    }

    private static bool Unavailable(Exception error, CancellationToken cancellationToken) => !cancellationToken.IsCancellationRequested
        && error is HttpRequestException or InvalidOperationException or TaskCanceledException or System.Text.Json.JsonException;
}
