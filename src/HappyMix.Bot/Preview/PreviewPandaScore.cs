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
    private const long Major = 900_001, DreamLeague = 900_002, MajorGroupA = 9_104, DreamPlayoffs = 9_105, Cologne = 900_003;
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
        (930_001, "csgo", "Grand final", "finished", -210, [3216, 3455], 3455, [1, 2], Cologne, []),
        (930_002, "csgo", "Semifinal 1", "finished", -235, [3216, 3240], 3216, [2, 0], Cologne, []),
        (930_003, "csgo", "Quarterfinal 2", "finished", -260, [3210, 3216], 3216, [0, 2], Cologne, []),
        (930_004, "csgo", "Group A", "finished", -300, [3216, 131441], 3216, [2, 1], Cologne, []),
        (930_005, "csgo", "Group A", "finished", -324, [124530, 3216], 124530, [2, 1], Cologne, []),
        (930_006, "csgo", "Group A", "finished", -348, [3216, 136955], 3216, [2, 0], Cologne, []),
        (920_003, "dota2", "Group stage", "finished", -44, [1699, 132557], 1699, [2, 0], DreamLeague, []),
        (920_004, "dota2", "Group stage", "finished", -68, [129904, 1699], 1699, [1, 2], DreamLeague, []),
        (920_001, "dota2", "Group stage", "finished", -20, [1699, 1657], 1657, [0, 2], DreamLeague, []),
        (920_002, "dota2", "Group stage", "not_started", 22, [1699, 129904], null, [], DreamLeague, []),
        (920_005, "dota2", "Group stage", "finished", -70, [1657, 132557], 1657, [2, 1], DreamLeague, []),
        (920_006, "dota2", "Group stage", "finished", -46, [129904, 1657], 129904, [2, 0], DreamLeague, []),
        (920_011, "dota2", "Semifinal 1", "not_started", 70, [], null, [], DreamPlayoffs, []),
        (920_012, "dota2", "Semifinal 2", "not_started", 74, [], null, [], DreamPlayoffs, []),
        (920_013, "dota2", "Grand final", "not_started", 98, [], null, [], DreamPlayoffs, [920_011, 920_012]),
        (940_001, "csgo", "Group A", "finished", -150, [3216, 131441], 3216, [2, 0], MajorGroupA, []),
        (940_002, "csgo", "Group A", "finished", -148, [3455, 3240], 3455, [2, 1], MajorGroupA, []),
        (940_003, "csgo", "Group A", "finished", -126, [3216, 3240], 3216, [2, 1], MajorGroupA, []),
        (940_004, "csgo", "Group A", "finished", -124, [3455, 131441], 131441, [1, 2], MajorGroupA, []),
        (940_005, "csgo", "Group A", "finished", -102, [3216, 3455], 3455, [1, 2], MajorGroupA, []),
        (940_006, "csgo", "Group A", "finished", -100, [3240, 131441], 3240, [2, 0], MajorGroupA, [])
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
            [_, "matches", var match, "games"] => Series.FirstOrDefault(series => series.Id.ToString(System.Globalization.CultureInfo.InvariantCulture) == match) is { Id: > 0 } series
                ? Games(series) : new JsonArray(),
            [var game, "tournaments", "running"] => game == "csgo" ? new JsonArray(Tournament(MajorGroupA), Tournament(Major)) : new JsonArray(Tournament(DreamLeague)),
            ["dota2", "tournaments", "upcoming"] => new JsonArray(Tournament(DreamPlayoffs)),
            [_, "tournaments", _] => new JsonArray(),
            ["tournaments", var tournament, "brackets" or "matches"] => new JsonArray(Series.Where(series => series.Tournament.ToString(System.Globalization.CultureInfo.InvariantCulture) == tournament)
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

    private static readonly string[] Maps = ["Mirage", "Inferno", "Nuke", "Ancient", "Anubis", "Dust II", "Overpass"];

    /// <summary>Maps that add up to the score, the loser's first; a running series has one more being played.</summary>
    private static JsonArray Games((long Id, string Game, string Name, string Status, double Hours, long[] Teams, long? Winner, int[] Score, long Tournament, long[] Previous) series)
    {
        if (series.Teams.Length < 2 || series.Score.Length < 2)
            return [];
        int behind = series.Score[0] < series.Score[1] ? 0 : 1, played = series.Score.Sum();
        bool live = series.Status == "running";
        return new JsonArray(Enumerable.Range(0, played + (live ? 1 : 0)).Select(index =>
        {
            bool done = index < played;
            int winner = index < series.Score[behind] ? behind : 1 - behind, lost = 4 + (int)((series.Id * 7 + index * 5) % 8);
            return (JsonNode)new JsonObject
            {
                ["id"] = series.Id * 10 + index, ["position"] = index + 1, ["status"] = done ? "finished" : "running", ["complete"] = done,
                ["winner"] = done ? new JsonObject { ["id"] = series.Teams[winner] } : null, ["length"] = done ? 1900 + (series.Id * 131 + index * 377) % 1500 : null,
                ["map"] = series.Game == "csgo" ? new JsonObject { ["name"] = Maps[(series.Id + index * 2) % Maps.Length] } : null,
                ["rounds_score"] = series.Game == "csgo" ? new JsonArray(series.Teams.Select((team, slot) => (JsonNode)new JsonObject
                    { ["team_id"] = team, ["score"] = !done ? 5 + slot * 2 : slot == winner ? 13 : lost }).ToArray()) : null
            };
        }).ToArray());
    }

    private static string League(long tournament) => tournament switch { Major or MajorGroupA => "BLAST", Cologne => "IEM", _ => "DreamLeague" };

    private static string Serie(long tournament) => tournament switch { Major or MajorGroupA => "Major 2026", Cologne => "Cologne 2026", _ => "Season 27 2026" };

    private static string Stage(long tournament) => tournament switch { MajorGroupA => "Group A", DreamLeague => "Group stage", _ => "Playoffs" };

    private static bool HasBracket(long tournament) => tournament is Major or DreamPlayoffs;

    private static string Status(string status) => status switch { "finished" => "past", "running" => "running", _ => "upcoming" };

    private static JsonObject Team(long id) => Teams.First(team => team.Id == id) is var team
        ? new JsonObject { ["id"] = team.Id, ["name"] = team.Name, ["acronym"] = team.Acronym, ["image_url"] = null } : [];

    private static JsonObject Tournament(long id) => new()
    {
        ["id"] = id, ["name"] = Stage(id), ["tier"] = "s", ["prizepool"] = League(id) == "BLAST" ? "1250000 United States Dollar" : null,
        ["begin_at"] = Start.AddDays(id switch { MajorGroupA => -7, DreamPlayoffs => 3, _ => -3 }).ToString("o"),
        ["end_at"] = Start.AddDays(id switch { MajorGroupA => -4, DreamPlayoffs => 5, _ => 2 }).ToString("o"), ["has_bracket"] = HasBracket(id),
        ["league"] = new JsonObject { ["id"] = id, ["name"] = League(id), ["image_url"] = null },
        ["serie"] = new JsonObject { ["id"] = id, ["full_name"] = Serie(id) },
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
            ["league"] = new JsonObject { ["id"] = series.Tournament, ["name"] = League(series.Tournament), ["image_url"] = null },
            ["serie"] = new JsonObject { ["id"] = series.Tournament, ["full_name"] = Serie(series.Tournament) },
            ["tournament"] = new JsonObject
            {
                ["id"] = series.Tournament, ["name"] = Stage(series.Tournament), ["tier"] = "s", ["has_bracket"] = HasBracket(series.Tournament)
            },
            ["opponents"] = new JsonArray(series.Teams.Select(team => (JsonNode)new JsonObject { ["type"] = "Team", ["opponent"] = Team(team) }).ToArray()),
            ["results"] = new JsonArray(series.Teams.Select((team, index) => (JsonNode)new JsonObject
                { ["team_id"] = team, ["score"] = series.Score.Length > index ? series.Score[index] : 0 }).ToArray()),
            ["winner_id"] = series.Winner, ["games"] = Games(series),
            ["streams_list"] = series.Status == "finished" ? new JsonArray() : new JsonArray(new JsonObject
                { ["raw_url"] = series.Game == "csgo" ? "https://www.twitch.tv/blastpremier" : "https://www.twitch.tv/dreamleague", ["main"] = true, ["language"] = "en", ["official"] = true }),
            ["previous_matches"] = new JsonArray(series.Previous.Select(previous => (JsonNode)new JsonObject
                { ["match_id"] = Math.Abs(previous), ["type"] = previous < 0 ? "loser" : "winner" }).ToArray())
        };
    }
}
