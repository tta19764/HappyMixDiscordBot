using System.Net;
using System.Text;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>
/// PandaScore for the preview: requests to api.pandascore.co are answered here with a sample week (a Major playoff
/// bracket with NAVI, and a Dota series), so the Esports pages have something to show without a token or network.
/// Every other request passes through.
/// </summary>
internal sealed class PreviewPandaScore : DelegatingHandler
{
    private const long Major = 900_001, DreamLeague = 900_002;
    private static readonly DateTimeOffset Start = DateTimeOffset.UtcNow;

    private static readonly (long Id, string Name, string Acronym)[] Teams =
    [
        (3216, "Natus Vincere", "NAVI"), (3210, "G2 Esports", "G2"), (136955, "FUT Esports", "FUT"), (131441, "Monte", "Monte"),
        (124530, "Team Spirit", "Spirit"), (3212, "FaZe Clan", "FaZe"), (3455, "Team Vitality", "VIT"), (3240, "MOUZ", "MOUZ"),
        (129381, "BetBoom Team", "B8"), (136497, "Inner Circle", "IC"),
        (1699, "Natus Vincere", "NAVI"), (129904, "Tundra Esports", "Tundra"), (1657, "Team Liquid", "Liquid"), (132557, "Monte", "Monte")
    ];

    /// <summary>
    /// The sample series: id, game path, name, status, start offset in hours, teams, winner, score, tournament, and the
    /// series it follows (a negative id: its loser). The quarterfinals start in another order than the bracket pairs them.
    /// </summary>
    private static readonly (long Id, string Game, string Name, string Status, double Hours, long[] Teams, long? Winner, int[] Score, long Tournament, long[] Previous)[] Series =
    [
        (910_001, "csgo", "Quarterfinal 1", "finished", -50, [3216, 3212], 3216, [2, 1], Major, []),
        (910_002, "csgo", "Quarterfinal 2", "finished", -47, [3455, 3210], 3455, [2, 1], Major, []),
        (910_003, "csgo", "Quarterfinal 3", "finished", -26, [124530, 3240], 124530, [2, 0], Major, []),
        (910_004, "csgo", "Quarterfinal 4", "finished", -23, [136955, 131441], 136955, [2, 1], Major, []),
        (910_005, "csgo", "Semifinal 1", "running", -0.5, [3216, 124530], null, [1, 0], Major, [910_001, 910_003]),
        (910_006, "csgo", "Semifinal 2", "not_started", 5, [3455, 136955], null, [], Major, [910_002, 910_004]),
        (910_008, "csgo", "3rd place decider", "not_started", 26, [], null, [], Major, [-910_005, -910_006]),
        (910_007, "csgo", "Grand final", "not_started", 30, [], null, [], Major, [910_005, 910_006]),
        (920_001, "dota2", "Group stage", "finished", -20, [1699, 1657], 1657, [0, 2], DreamLeague, []),
        (920_002, "dota2", "Group stage", "not_started", 22, [1699, 129904], null, [], DreamLeague, [])
    ];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri is not { Host: "api.pandascore.co" } uri)
            return base.SendAsync(request, cancellationToken);
        string[] part = uri.AbsolutePath.Trim('/').Split('/');
        var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
        long? opponent = long.TryParse(query["filter[opponent_id]"], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out long id) ? id : null;
        bool firstPage = query["page"] is null or "1";
        JsonNode body = part switch
        {
            [var game, "matches", var status] when game is "csgo" or "dota2" && firstPage => new JsonArray(Series
                .Where(series => series.Game == game && Status(series.Status) == status && (opponent is null || series.Teams.Contains(opponent.Value)))
                .Select(series => (JsonNode)Match(series)).ToArray()),
            [var game, "matches", _] when game is "csgo" or "dota2" => new JsonArray(),
            ["matches", var match] => Series.FirstOrDefault(series => series.Id.ToString(System.Globalization.CultureInfo.InvariantCulture) == match) is { Id: > 0 } found
                ? Match(found) : new JsonObject(),
            [_, "matches", _, "games"] => new JsonArray(),
            [var game, "tournaments", "running"] => new JsonArray(Tournament(game == "csgo" ? Major : DreamLeague)),
            [_, "tournaments", _] => new JsonArray(),
            ["tournaments", var tournament, "brackets"] => new JsonArray(Series.Where(series => series.Tournament.ToString(System.Globalization.CultureInfo.InvariantCulture) == tournament)
                .Select(series => (JsonNode)Match(series)).ToArray()),
            ["teams"] or [_, "teams"] => new JsonArray(Teams.Where(team => query["filter[id]"] is not { } ids || ids.Split(',').Contains(team.Id.ToString(System.Globalization.CultureInfo.InvariantCulture)))
                .Where(team => query["search[name]"] is not { } search || team.Name.Contains(search, StringComparison.OrdinalIgnoreCase))
                .Select(team => (JsonNode)Team(team.Id)).ToArray()),
            _ => new JsonArray()
        };
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json"),
            RequestMessage = request
        });
    }

    private static string Status(string status) => status switch { "finished" => "past", "running" => "running", _ => "upcoming" };

    private static JsonObject Team(long id) => Teams.First(team => team.Id == id) is var team
        ? new JsonObject { ["id"] = team.Id, ["name"] = team.Name, ["acronym"] = team.Acronym, ["image_url"] = null } : [];

    private static JsonObject Tournament(long id) => new()
    {
        ["id"] = id, ["name"] = id == Major ? "Playoffs" : "Group stage", ["tier"] = "s", ["prizepool"] = id == Major ? "1250000 United States Dollar" : null,
        ["begin_at"] = Start.AddDays(-3).ToString("o"), ["end_at"] = Start.AddDays(2).ToString("o"), ["has_bracket"] = id == Major,
        ["league"] = new JsonObject { ["id"] = id, ["name"] = id == Major ? "BLAST Major" : "DreamLeague", ["image_url"] = null },
        ["serie"] = new JsonObject { ["id"] = id, ["full_name"] = id == Major ? "Major 2026" : "Season 27 2026" },
        ["teams"] = new JsonArray(Series.Where(series => series.Tournament == id).SelectMany(series => series.Teams).Distinct().Select(team => (JsonNode)Team(team)).ToArray())
    };

    private static JsonObject Match((long Id, string Game, string Name, string Status, double Hours, long[] Teams, long? Winner, int[] Score, long Tournament, long[] Previous) series)
    {
        var begin = Start.AddHours(series.Hours);
        string teams = series.Teams.Length == 2 ? $"{Team(series.Teams[0])["acronym"]} vs {Team(series.Teams[1])["acronym"]}" : "TBD vs TBD";
        return new JsonObject
        {
            ["id"] = series.Id, ["name"] = $"{series.Name}: {teams}", ["status"] = series.Status, ["begin_at"] = begin.ToString("o"),
            ["end_at"] = series.Status == "finished" ? begin.AddHours(2.5).ToString("o") : null, ["number_of_games"] = 3,
            ["league"] = new JsonObject { ["id"] = series.Tournament, ["name"] = series.Tournament == Major ? "BLAST Major" : "DreamLeague", ["image_url"] = null },
            ["serie"] = new JsonObject { ["id"] = series.Tournament, ["full_name"] = series.Tournament == Major ? "Major 2026" : "Season 27 2026" },
            ["tournament"] = new JsonObject
            {
                ["id"] = series.Tournament, ["name"] = series.Tournament == Major ? "Playoffs" : "Group stage", ["tier"] = "s", ["has_bracket"] = series.Tournament == Major
            },
            ["opponents"] = new JsonArray(series.Teams.Select(team => (JsonNode)new JsonObject { ["type"] = "Team", ["opponent"] = Team(team) }).ToArray()),
            ["results"] = new JsonArray(series.Teams.Select((team, index) => (JsonNode)new JsonObject
                { ["team_id"] = team, ["score"] = series.Score.Length > index ? series.Score[index] : 0 }).ToArray()),
            ["winner_id"] = series.Winner, ["games"] = new JsonArray(), ["streams_list"] = new JsonArray(),
            ["previous_matches"] = new JsonArray(series.Previous.Select(previous => (JsonNode)new JsonObject
                { ["match_id"] = Math.Abs(previous), ["type"] = previous < 0 ? "loser" : "winner" }).ToArray())
        };
    }
}
