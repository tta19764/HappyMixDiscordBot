using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Esports;
using HappyMix.Domain.Esports;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace HappyMix.Infrastructure.PandaScore;

/// <summary>
/// A team's last and next series and its tournaments, from PandaScore. Answers are kept in memory (a team for 15 minutes,
/// the tournament lists for an hour, finished maps for good) so the page stays well inside the provider's request limit.
/// CS2 map names and rounds need PandaScore's historical plan: when the token is refused for them, that is remembered for
/// a few hours and the page shows series scores and map winners only.
/// </summary>
internal sealed partial class PandaScoreTeamHistory(IHttpClientFactory httpClientFactory, IOptions<PandaScoreOptions> options, TimeProvider time,
    ILogger<PandaScoreTeamHistory> logger) : IEsportsTeamHistory
{
    private static readonly TimeSpan TeamFor = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan TournamentsFor = TimeSpan.FromHours(1);
    private static readonly TimeSpan LockedFor = TimeSpan.FromHours(6);
    private static readonly TimeSpan BracketFor = TimeSpan.FromMinutes(10);
    private readonly ConcurrentDictionary<long, (DateTimeOffset Expires, EsportsBracket? Bracket)> brackets = new();
    private readonly ConcurrentDictionary<long, (DateTimeOffset Expires, IReadOnlyList<EsportsStanding> Table)> tables = new();
    private readonly ConcurrentDictionary<(Esport, long, int), (DateTimeOffset Expires, EsportsTeamHistory History)> teams = new();
    private readonly ConcurrentDictionary<Esport, (DateTimeOffset Expires, IReadOnlyList<(EsportsTournament Tournament, long[] Teams)> List)> tournaments = new();
    /// <summary>Finished CS2 maps by series id: they don't change.</summary>
    private readonly ConcurrentDictionary<long, IReadOnlyList<EsportsGame>> maps = new();
    private DateTimeOffset mapsLockedUntil;

    public IReadOnlyList<long> FollowedTeams(Esport game, GuildEsportsPreferences preferences)
    {
        var settings = options.Value;
        long[] ids = game == Esport.CounterStrike2
            ? preferences.CounterStrikeTeamIds ?? settings.CounterStrikeTeamIds ?? Aliases(preferences.CounterStrikeTeamAliases ?? settings.CounterStrikeTeamAliases,
                PandaScoreOptions.BuiltInCounterStrikeTeamIds)
            : preferences.Dota2TeamIds ?? settings.Dota2TeamIds ?? Aliases(preferences.Dota2TeamAliases ?? settings.Dota2TeamAliases,
                PandaScoreOptions.BuiltInDota2TeamIds);
        return ids.Distinct().ToArray();
    }

    private static long[] Aliases(Dictionary<string, long> aliases, long[] fallback) => aliases.Count > 0 ? aliases.Values.ToArray() : fallback;

    public async Task<EsportsTeamHistory> GetAsync(Esport game, long teamId, int count, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        if (teams.TryGetValue((game, teamId, count), out var saved) && saved.Expires > now)
            return saved.History;

        string path = Path(game);
        string title = game == Esport.CounterStrike2 ? "&filter[videogame_title]=cs-2" : "";
        string team = teamId.ToString(CultureInfo.InvariantCulture);
        // "past" also lists canceled and postponed series (no winner, no date): extra are asked for and those are left out.
        var pastTask = GetAsync($"{path}/matches/past?filter[opponent_id]={team}&sort=-end_at&per_page={Math.Min(50, count * 3)}{title}", cancellationToken);
        var runningTask = GetAsync($"{path}/matches/running?filter[opponent_id]={team}&per_page=10{title}", cancellationToken);
        var upcomingTask = GetAsync($"{path}/matches/upcoming?filter[opponent_id]={team}&sort=begin_at&per_page=20{title}", cancellationToken);
        using var past = await pastTask;
        using var running = await runningTask;
        using var upcoming = await upcomingTask;

        var recent = Played(Matches(past.RootElement, game)).Take(count).ToList();
        bool details = game == Esport.CounterStrike2 && await AddMapsAsync(recent, cancellationToken);
        var next = Matches(running.RootElement, game).Concat(Matches(upcoming.RootElement, game))
            .GroupBy(match => match.Id).Select(group => group.First())
            .OrderBy(match => match.BeginAt ?? DateTimeOffset.MaxValue).ToArray();

        // Tournaments: the ones listing the team, and the ones of its coming series (listed teams can lag behind the schedule).
        var listed = (await TournamentsAsync(game, cancellationToken)).Where(item => item.Teams.Contains(teamId)).Select(item => item.Tournament);
        var fromMatches = TournamentsOf(running.RootElement, "running").Concat(TournamentsOf(upcoming.RootElement, "upcoming"));
        var all = listed.Concat(fromMatches).GroupBy(tournament => tournament.Id)
            .Select(group => group.OrderByDescending(tournament => tournament.Teams).First() with
            {
                Status = group.Any(tournament => tournament.Status == "running") ? "running" : "upcoming",
                HasBracket = group.Any(tournament => tournament.HasBracket)
            })
            .OrderBy(tournament => tournament.Status == "running" ? 0 : 1).ThenBy(tournament => tournament.BeginAt ?? DateTimeOffset.MaxValue)
            .ToArray();

        var opponent = recent.Concat(next).SelectMany(match => match.Opponents).FirstOrDefault(item => item.Id == teamId);
        var history = new EsportsTeamHistory(opponent is null ? null : new EsportsTeam(opponent.Id, opponent.Name, opponent.Acronym, null, opponent.ImageUrl),
            recent, next, all, game == Esport.Dota2 || details);
        if (teams.Count > 200)
            teams.Clear();
        teams[(game, teamId, count)] = (now + TeamFor, history);
        return history;
    }

    /// <summary>
    /// Adds map names and rounds to finished CS2 series. True when at least one map name was found. A series whose
    /// details couldn't be read keeps the list's winners and lengths and is asked again next time; the reason is logged.
    /// </summary>
    private async Task<bool> AddMapsAsync(List<EsportsMatch> recent, CancellationToken cancellationToken)
    {
        bool found = false;
        for (int index = 0; index < recent.Count; index++)
        {
            if (time.GetUtcNow() < mapsLockedUntil)
                return found;
            var match = recent[index];
            if (!maps.TryGetValue(match.Id, out var details))
            {
                details = await MapsOfAsync(match, cancellationToken);
                if (details is null)
                    continue;
                // Only answers with maps are kept for good: one without may be filled in later by the provider.
                if (details.Any(game => game.Map is not null))
                {
                    if (maps.Count > 2000)
                        maps.Clear();
                    maps[match.Id] = details;
                }
            }
            recent[index] = match with { Games = WithMaps(match.Games, details) };
            found |= details.Any(game => game.Map is not null);
        }
        return found;
    }

    /// <summary>The list's maps (winner, length) with the map name and rounds of the details, matched by id or position.</summary>
    internal static IReadOnlyList<EsportsGame> WithMaps(IReadOnlyCollection<EsportsGame> listed, IReadOnlyList<EsportsGame> details)
    {
        if (listed.Count == 0)
            return details;
        return listed.Select(game => (details.FirstOrDefault(detail => detail.Id == game.Id) ?? details.FirstOrDefault(detail => detail.Position == game.Position))
                is { } detail
                ? game with { Map = detail.Map ?? game.Map, Rounds = detail.Rounds.Count > 0 ? detail.Rounds : game.Rounds, LengthSeconds = game.LengthSeconds ?? detail.LengthSeconds }
                : game)
            .OrderBy(game => game.Position).ToArray();
    }

    /// <summary>
    /// One series' maps: csgo/matches/{id}/games, or, when that isn't found, each map from csgo/games/{id}. Null when they
    /// couldn't be read; a refusal (401/403: the plan has no historical data) stops asking for a few hours.
    /// </summary>
    private async Task<IReadOnlyList<EsportsGame>?> MapsOfAsync(EsportsMatch match, CancellationToken cancellationToken)
    {
        string id = match.Id.ToString(CultureInfo.InvariantCulture);
        try
        {
            using var document = await GetAsync($"csgo/matches/{id}/games", cancellationToken);
            return ParseGames(document.RootElement);
        }
        catch (HttpRequestException error) when (error.StatusCode == HttpStatusCode.NotFound && match.Games.Count > 0)
        {
            var games = new List<EsportsGame>();
            try
            {
                foreach (var game in match.Games)
                {
                    using var document = await GetAsync($"csgo/games/{game.Id.ToString(CultureInfo.InvariantCulture)}", cancellationToken);
                    games.AddRange(ParseGames(document.RootElement));
                }
                return games;
            }
            catch (HttpRequestException inner)
            {
                return Failed(inner, id);
            }
        }
        catch (HttpRequestException error)
        {
            return Failed(error, id);
        }
    }

    private IReadOnlyList<EsportsGame>? Failed(HttpRequestException error, string matchId)
    {
        if (error.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
        {
            mapsLockedUntil = time.GetUtcNow() + LockedFor;
            LogMapsLocked(logger, (int)error.StatusCode);
        }
        else
            LogMapsFailed(logger, matchId, error.StatusCode is { } status ? (int)status : 0, error.Message);
        return null;
    }

    private async Task<IReadOnlyList<(EsportsTournament Tournament, long[] Teams)>> TournamentsAsync(Esport game, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        if (tournaments.TryGetValue(game, out var saved) && saved.Expires > now)
            return saved.List;
        string path = Path(game);
        string title = game == Esport.CounterStrike2 ? "&filter[videogame_title]=cs-2" : "";
        var list = new List<(EsportsTournament, long[])>();
        foreach (string status in new[] { "running", "upcoming" })
        {
            using var document = await GetAsync($"{path}/tournaments/{status}?sort=begin_at&per_page=100{title}", cancellationToken);
            if (document.RootElement.ValueKind != JsonValueKind.Array)
                continue;
            foreach (var item in document.RootElement.EnumerateArray())
            {
                long[] ids = item.TryGetProperty("teams", out var listed) && listed.ValueKind == JsonValueKind.Array
                    ? listed.EnumerateArray().Select(team => Long(team, "id")).OfType<long>().ToArray() : [];
                if (Tournament(item, item, status, ids.Length) is { } tournament)
                    list.Add((tournament, ids));
            }
        }
        tournaments[game] = (now + TournamentsFor, list);
        return list;
    }

    private static IEnumerable<EsportsTournament> TournamentsOf(JsonElement matches, string status) =>
        matches.ValueKind != JsonValueKind.Array ? [] : matches.EnumerateArray()
            .Where(match => match.TryGetProperty("tournament", out var tournament) && tournament.ValueKind == JsonValueKind.Object)
            .Select(match => Tournament(match.GetProperty("tournament"), match, status, 0)).OfType<EsportsTournament>();

    /// <summary>A tournament from its own object; league and serie come from <paramref name="owner"/> (the tournament or a match).</summary>
    private static EsportsTournament? Tournament(JsonElement tournament, JsonElement owner, string status, int teamCount)
    {
        if (Long(tournament, "id") is not { } id || Text(tournament, "name") is not { } name)
            return null;
        var league = owner.TryGetProperty("league", out var leagueElement) && leagueElement.ValueKind == JsonValueKind.Object ? leagueElement : default;
        var serie = owner.TryGetProperty("serie", out var serieElement) && serieElement.ValueKind == JsonValueKind.Object ? serieElement : default;
        return new EsportsTournament(id, name, league.ValueKind == JsonValueKind.Object ? Text(league, "name") ?? "" : "",
            serie.ValueKind == JsonValueKind.Object ? Text(serie, "full_name") ?? Text(serie, "name") : null,
            Time(tournament, "begin_at"), Time(tournament, "end_at"), status, Text(tournament, "tier"), Text(tournament, "prizepool"),
            league.ValueKind == JsonValueKind.Object ? Text(league, "image_url") : null, teamCount)
        {
            HasBracket = tournament.TryGetProperty("has_bracket", out var bracket) && bracket.ValueKind == JsonValueKind.True
        };
    }

    public async Task<EsportsBracket?> GetBracketAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        if (brackets.TryGetValue(tournament.Id, out var saved) && saved.Expires > now)
            return saved.Bracket;
        using var document = await GetAsync($"tournaments/{tournament.Id}/brackets?per_page=100", cancellationToken);
        var bracket = Bracket(document.RootElement, tournament, game);
        brackets[tournament.Id] = (now + BracketFor, bracket);
        return bracket;
    }

    public async Task<IReadOnlyList<(EsportsTournament Tournament, IReadOnlyList<long> Teams)>> GetTournamentsAsync(Esport game, CancellationToken cancellationToken) =>
        (await TournamentsAsync(game, cancellationToken)).Select(item => (item.Tournament, (IReadOnlyList<long>)item.Teams)).DistinctBy(item => item.Tournament.Id).ToArray();

    public async Task<IReadOnlyList<EsportsStanding>> GetStandingsAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken)
    {
        var now = time.GetUtcNow();
        if (tables.TryGetValue(tournament.Id, out var saved) && saved.Expires > now)
            return saved.Table;
        IReadOnlyList<EsportsStanding> table = [];
        try
        {
            using var document = await GetAsync($"tournaments/{tournament.Id}/standings?per_page=100", cancellationToken);
            table = Standings(document.RootElement);
        }
        catch (HttpRequestException error) when (error.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden)
        {
            // The plan or the tournament has no table: it is counted from the series.
        }
        if (table.Count == 0)
        {
            using var document = await GetAsync($"tournaments/{tournament.Id}/matches?per_page=100", cancellationToken);
            table = GroupTable.From(Matches(document.RootElement, game).ToArray());
        }
        if (tables.Count > 200)
            tables.Clear();
        tables[tournament.Id] = (now + BracketFor, table);
        return table;
    }

    /// <summary>A group's rows. Rows of playoffs have a place but no wins, and are left out.</summary>
    internal static IReadOnlyList<EsportsStanding> Standings(JsonElement list) => list.ValueKind != JsonValueKind.Array ? [] : list.EnumerateArray()
        .Where(row => Long(row, "wins") is not null && row.TryGetProperty("team", out var team) && team.ValueKind == JsonValueKind.Object && Long(team, "id") is not null)
        .Select(row =>
        {
            var team = row.GetProperty("team");
            int Count(string name) => (int)(Long(row, name) ?? 0);
            return new EsportsStanding(Count("rank"), new EsportsOpponent(Long(team, "id")!.Value, Text(team, "name") ?? "?", Text(team, "acronym")) { ImageUrl = Text(team, "image_url") },
                Count("wins"), Count("ties"), Count("losses"), Count("game_wins"), Count("game_losses"));
        })
        .OrderBy(row => row.Rank).ToArray();

    /// <summary>The bracket's series with the series each follows; null when the answer has none.</summary>
    internal static EsportsBracket? Bracket(JsonElement list, EsportsTournament tournament, Esport game)
    {
        if (list.ValueKind != JsonValueKind.Array)
            return null;
        var matches = new List<EsportsBracketMatch>();
        foreach (var item in list.EnumerateArray())
            if (Match(item, game) is { } match)
            {
                var previous = item.TryGetProperty("previous_matches", out var links) && links.ValueKind == JsonValueKind.Array
                    ? links.EnumerateArray().Where(link => Long(link, "match_id") is not null)
                        .Select(link => (Long(link, "match_id")!.Value, Text(link, "type") == "loser")).ToArray()
                    : [];
                matches.Add(new EsportsBracketMatch(match with { TournamentId = tournament.Id }, previous));
            }
        return matches.Count == 0 ? null : new EsportsBracket(tournament, matches);
    }

    public async Task<EsportsMatch?> GetMatchAsync(Esport game, long matchId, CancellationToken cancellationToken)
    {
        string id = matchId.ToString(CultureInfo.InvariantCulture);
        try
        {
            using var document = await GetAsync($"matches/{id}", cancellationToken);
            return Match(document.RootElement, game);
        }
        catch (HttpRequestException error) when (error.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
        catch (HttpRequestException error) when (!cancellationToken.IsCancellationRequested)
        {
            // The single-series call can be refused (plan limits for a game) while the lists the Esports page uses still work:
            // ask the game's match list for just this series.
            LogMatchRefused(logger, id, (int?)error.StatusCode ?? 0, error.Message);
            using var list = await GetAsync($"{Path(game)}/matches?filter[id]={id}", cancellationToken);
            return Matches(list.RootElement, game).FirstOrDefault(match => match.Id == matchId);
        }
    }

    /// <summary>Series that were played to a result: finished with a winner. Canceled, postponed and unscored ones are left out.</summary>
    internal static IEnumerable<EsportsMatch> Played(IEnumerable<EsportsMatch> matches) =>
        matches.Where(match => match.IsFinished && match.WinnerId is > 0)
            .OrderByDescending(match => match.EndAt ?? match.BeginAt ?? DateTimeOffset.MinValue);

    internal static IEnumerable<EsportsMatch> Matches(JsonElement list, Esport game) =>
        list.ValueKind != JsonValueKind.Array ? [] : list.EnumerateArray().Select(match => Match(match, game)).OfType<EsportsMatch>();

    internal static EsportsMatch? Match(JsonElement match, Esport game)
    {
        if (Long(match, "id") is not { } id)
            return null;
        var opponents = new List<EsportsOpponent>();
        if (match.TryGetProperty("opponents", out var slots) && slots.ValueKind == JsonValueKind.Array)
            foreach (var slot in slots.EnumerateArray())
                if (slot.TryGetProperty("opponent", out var team) && team.ValueKind == JsonValueKind.Object && Long(team, "id") is { } teamId)
                    opponents.Add(new EsportsOpponent(teamId, Text(team, "name") ?? "?", Text(team, "acronym")) { ImageUrl = Text(team, "image_url") });
        var results = match.TryGetProperty("results", out var scores) && scores.ValueKind == JsonValueKind.Array
            ? scores.EnumerateArray().Where(item => Long(item, "team_id") is not null)
                .Select(item => new EsportsTeamResult(Long(item, "team_id")!.Value, (int)(Long(item, "score") ?? 0))).ToArray()
            : [];
        var tournament = match.TryGetProperty("tournament", out var tournamentElement) && tournamentElement.ValueKind == JsonValueKind.Object ? tournamentElement : default;
        bool hasTournament = tournament.ValueKind == JsonValueKind.Object;
        // A series that hasn't started has no begin_at yet; its planned time is scheduled_at.
        return new EsportsMatch(id, Text(match, "name") ?? "", Time(match, "begin_at") ?? Time(match, "scheduled_at"), Text(match, "status") ?? "",
            match.TryGetProperty("league", out var league) && league.ValueKind == JsonValueKind.Object ? Text(league, "name") ?? "" : "",
            hasTournament ? Text(tournament, "name") ?? "" : "", opponents, results,
            match.TryGetProperty("games", out var games) ? ParseGames(games) : [], Long(match, "winner_id"),
            hasTournament ? Long(tournament, "id") : null, game)
        {
            BestOf = (int?)Long(match, "number_of_games"),
            LeagueImageUrl = league.ValueKind == JsonValueKind.Object ? Text(league, "image_url") : null,
            SerieName = match.TryGetProperty("serie", out var serie) && serie.ValueKind == JsonValueKind.Object ? Text(serie, "full_name") : null,
            Tier = hasTournament ? Text(tournament, "tier") : null,
            EndAt = Time(match, "end_at")
        };
    }

    /// <summary>Maps or games: winner, length, and for CS2 game details the map and rounds per team ("rounds_score").</summary>
    internal static IReadOnlyList<EsportsGame> ParseGames(JsonElement games) =>
        (games.ValueKind == JsonValueKind.Array ? games.EnumerateArray().ToArray() : games.ValueKind == JsonValueKind.Object ? [games] : [])
            .Where(game => Long(game, "id") is not null)
            .Select(game => new EsportsGame(Long(game, "id")!.Value, (int)(Long(game, "position") ?? 0), Text(game, "status") ?? "",
                game.TryGetProperty("complete", out var complete) && complete.ValueKind == JsonValueKind.True,
                game.TryGetProperty("winner", out var winner) && winner.ValueKind == JsonValueKind.Object ? Long(winner, "id") : null)
            {
                Map = game.TryGetProperty("map", out var map) && map.ValueKind == JsonValueKind.Object ? Text(map, "name") : null,
                Rounds = game.TryGetProperty("rounds_score", out var rounds) && rounds.ValueKind == JsonValueKind.Array
                    ? rounds.EnumerateArray().Where(item => Long(item, "team_id") is not null)
                        .Select(item => new EsportsTeamResult(Long(item, "team_id")!.Value, (int)(Long(item, "score") ?? 0))).ToArray()
                    : [],
                LengthSeconds = (int?)Long(game, "length")
            })
            .OrderBy(game => game.Position)
            .ToArray();

    private static string Path(Esport game) => game == Esport.Dota2 ? "dota2" : "csgo";

    private async Task<JsonDocument> GetAsync(string path, CancellationToken cancellationToken)
    {
        string? token = options.Value.Token;
        if (string.IsNullOrWhiteSpace(token))
            throw new InvalidOperationException("A PandaScore API token is required. Set PandaScore__Token.");
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await httpClientFactory.CreateClient(PandaScoreTeamDirectory.HttpClientName).SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        await using var body = await response.Content.ReadAsStreamAsync(cancellationToken);
        return await JsonDocument.ParseAsync(body, cancellationToken: cancellationToken);
    }

    private static string? Text(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && value.GetString() is { Length: > 0 } text ? text.Trim() : null;

    private static long? Long(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out long number) ? number : null;

    private static DateTimeOffset? Time(JsonElement element, string name) =>
        Text(element, name) is { } text && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? at : null;

    [LoggerMessage(Level = LogLevel.Warning, Message = "PandaScore refused CS2 map details with HTTP {Status}: map names and rounds need its historical plan. Showing series scores only; asking again in 6 hours.")]
    private static partial void LogMapsLocked(ILogger logger, int status);

    [LoggerMessage(Level = LogLevel.Warning, Message = "PandaScore refused series {MatchId} (HTTP {Status}: {Reason}); reading it from the game's match list instead")]
    private static partial void LogMatchRefused(ILogger logger, string matchId, int status, string reason);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't read the CS2 maps of PandaScore series {MatchId} (HTTP {Status}): {Reason}")]
    private static partial void LogMapsFailed(ILogger logger, string matchId, int status, string reason);
}
