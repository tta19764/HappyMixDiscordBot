using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using HappyMix.Application.Abstractions.Stats;

namespace HappyMix.Bot.Preview;

/// <summary>
/// FACEIT's Data API for the preview (<c>open.faceit.com</c>): a few seeded Steam accounts have a made-up CS2 account
/// with level, Elo, lifetime stats and maps, and matches over several seasons; everyone else has none. One match room
/// (<see cref="Room"/>) is in its map vote. Every other request passes through.
/// </summary>
internal sealed class PreviewFaceit : DelegatingHandler
{
    /// <summary>Preview people (by index) with a FACEIT account, and their card.</summary>
    public static readonly IReadOnlyDictionary<int, Cs2Profile> Players = new Dictionary<int, Cs2Profile>
    {
        [0] = new("preview-faceit-0", "oleh_one_tap", 7, 1480, 312, 52, 1.08, 47,
            [Map("Mirage", 96, 55, 1.12, 46), Map("Inferno", 71, 49, 1.01, 48), Map("Nuke", 54, 52, 1.10, 44), Map("Ancient", 40, 45, 0.94, 50), Map("Anubis", 31, 58, 1.21, 47)])
            { Wins = 162, LongestStreak = 7, CurrentStreak = 2, Recent = "WWLWL", Adr = 81.4, Country = "UA", Region = "EU" },
        [1] = new("preview-faceit-1", "anna.awp", 9, 1890, 655, 57, 1.31, 41,
            [Map("Dust2", 180, 60, 1.38, 39), Map("Nuke", 122, 54, 1.27, 42), Map("Mirage", 110, 57, 1.30, 40), Map("Inferno", 98, 51, 1.22, 43)])
            { Wins = 373, LongestStreak = 11, CurrentStreak = 4, Recent = "WWWWL", Adr = 88.2, Country = "UA", Region = "EU" },
        [3] = new("preview-faceit-3", "ihor_entry", 4, 960, 88, 45, 0.91, 52, [Map("Ancient", 30, 47, 0.95, 53), Map("Mirage", 22, 41, 0.84, 51)])
            { Wins = 40, LongestStreak = 4, CurrentStreak = 0, Recent = "LLWLW", Adr = 69.7, Country = "UA", Region = "EU" },
        [7] = new("preview-faceit-7", "kateryna_clutch", 10, 2610, 1204, 61, 1.44, 50,
            [Map("Anubis", 340, 63, 1.49, 51), Map("Mirage", 290, 59, 1.41, 49), Map("Ancient", 210, 60, 1.39, 52), Map("Nuke", 160, 58, 1.47, 48), Map("Inferno", 120, 55, 1.33, 50)])
            { Wins = 734, LongestStreak = 15, CurrentStreak = 6, Recent = "WWWWW", Adr = 95.6, Country = "PL", Region = "EU" }
    };

    /// <summary>The match of the preview: the members above and someone unknown against five strangers.</summary>
    public const string Room = "1-11111111-2222-3333-4444-555555555555";

    private static readonly Cs2Profile Friend = new("preview-friend", "a_friend", 6, 1300, 240, 50, 1.02, 45, [Map("Mirage", 90, 51, 1.03, 45), Map("Dust2", 60, 53, 1.05, 44)]);

    private static readonly Cs2Profile[] Opponents =
    [
        new("preview-foe-0", "n1ghtfall", 8, 1690, 540, 53, 1.17, 49, [Map("Mirage", 210, 58, 1.22, 48), Map("Inferno", 130, 50, 1.10, 47), Map("Nuke", 40, 41, 0.97, 45)]),
        new("preview-foe-1", "Sm0keCrisp", 7, 1510, 402, 51, 1.04, 44, [Map("Mirage", 160, 57, 1.10, 45), Map("Ancient", 70, 47, 0.96, 42), Map("Anubis", 55, 44, 0.92, 43)]),
        new("preview-foe-2", "tapko", 9, 1820, 910, 54, 1.24, 55, [Map("Dust2", 300, 55, 1.27, 56), Map("Mirage", 220, 56, 1.25, 55), Map("Cache", 61, 59, 1.31, 54)]),
        new("preview-foe-3", "B-rush-only", 6, 1290, 198, 48, 0.98, 41, [Map("Inferno", 80, 52, 1.03, 42), Map("Nuke", 44, 40, 0.88, 40)]),
        new("preview-foe-4", "just.a.very.long.nickname", 7, 1460, 355, 50, 1.01, 46, [Map("Mirage", 120, 54, 1.06, 47), Map("Ancient", 66, 45, 0.95, 44)])
    ];

    private static Cs2Profile? ById(string path) => Players.Values.Append(Friend).Concat(Opponents).FirstOrDefault(item => path.Split('/').Contains(item.FaceitId));

    /// <summary>The Elo of the last days, ending with today's: a made-up walk that is the same every time.</summary>
    public static Cs2Profile WithHistory(Cs2Profile card, int person, DateOnly today)
    {
        int days = person == 3 ? 5 : 60, elo = card.Elo ?? 1000;
        var points = new List<EloPoint> { new(today, elo) };
        for (int back = 1; back < days; back++)
        {
            elo -= ((back * back * 3 + back * 7 + person * 13) % 11) switch { 0 or 4 or 9 => 25, 1 or 5 => -24, 2 or 7 => 26, 3 => 50, 6 or 8 => -22, _ => 0 };
            points.Add(new EloPoint(today.AddDays(-back), elo));
        }
        points.Reverse();
        return card with { EloHistory = points };
    }

    private static readonly string[] MapNames = ["de_mirage", "de_inferno", "de_dust2", "de_nuke", "de_anubis", "de_ancient"];
    private static readonly TimeSpan Slot = TimeSpan.FromHours(11);

    /// <summary>
    /// The person's matches, newest first: one time in <see cref="Slot"/> hours is a match of whoever plays it, all on one
    /// side, so members have games together. The same every time, however late it is asked.
    /// </summary>
    public static IEnumerable<FaceitMatch> Matches(int person, ulong userId, DateTimeOffset now)
    {
        var card = Players[person];
        int left = card.Matches;
        long newest = (now - DateTimeOffset.UnixEpoch).Ticks / Slot.Ticks;
        for (long slot = newest; left > 0; slot--)
        {
            long mixed = Mix(slot);
            if (person switch { 7 => mixed % 5 == 4, 1 => mixed % 2 == 1, _ => mixed % 3 != 0 })
                continue;
            left--;
            bool won = mixed % 100 < 40 + slot / 90 % 4 * 6;
            int rounds = 16 + (int)(mixed % 8), lost = rounds - 13;
            int deaths = 11 + (int)((mixed + person) % 9), kills = (int)Math.Round(deaths * (card.KillDeath ?? 1) * (0.7 + (mixed + person * 31) % 60 / 100.0));
            var finished = DateTimeOffset.UnixEpoch + Slot * slot;
            yield return new FaceitMatch(userId, SteamId(person), $"1-preview-{slot}", 1, finished, won, MapNames[(slot + mixed) % MapNames.Length], kills, deaths, 3 + (int)(mixed % 6),
                Math.Round((double)kills / deaths, 2), finished.Year < 2024 ? null : Math.Round((card.Adr ?? 75) * (0.75 + (mixed + person * 17) % 50 / 100.0), 1),
                35 + (mixed + person * 5) % 30, rounds, won ? 13 : lost, won ? lost : 13);
        }
    }

    /// <summary>Always the same number from 0 to 1008 for a slot, without a pattern from one slot to the next.</summary>
    private static long Mix(long slot)
    {
        ulong mixed = unchecked((ulong)slot * 0x9E3779B97F4A7C15);
        mixed = unchecked((mixed ^ mixed >> 32) * 0xD6E8FEB86659FD93);
        return (long)((mixed ^ mixed >> 32) % 1009);
    }

    private static JsonObject Match(FaceitMatch match) => new()
    {
        ["stats"] = new JsonObject
        {
            ["Match Id"] = match.MatchId, ["Match Round"] = "1", ["Game Mode"] = "5v5", ["Match Finished At"] = match.FinishedAt.ToUnixTimeMilliseconds(), ["Result"] = match.Won ? "1" : "0",
            ["Map"] = match.Map, ["Score"] = $"{match.OurScore} / {match.TheirScore}", ["Rounds"] = Text(match.Rounds), ["Kills"] = Text(match.Kills), ["Deaths"] = Text(match.Deaths),
            ["Assists"] = Text(match.Assists), ["K/D Ratio"] = Text(match.KillDeath), ["ADR"] = Text(match.Adr), ["Headshots %"] = Text(match.Headshots)
        }
    };

    private static JsonObject Player(Cs2Profile found) => new()
    {
        ["player_id"] = found.FaceitId, ["nickname"] = found.Nickname,
        ["country"] = found.Country?.ToLowerInvariant(),
        ["games"] = new JsonObject { ["cs2"] = new JsonObject { ["skill_level"] = found.Level, ["faceit_elo"] = found.Elo, ["region"] = found.Region } }
    };

    private static JsonObject Team(string name, IEnumerable<Cs2Profile> players) => new()
    {
        ["name"] = name,
        ["roster"] = new JsonArray(players.Select(player => (JsonNode)new JsonObject
        {
            ["player_id"] = player.FaceitId, ["nickname"] = player.Nickname, ["game_skill_level"] = player.Level
        }).ToArray())
    };

    private static Cs2Map Map(string name, int matches, double winRate, double kd, double headshots) =>
        new(name, matches, winRate) { Wins = (int)Math.Round(matches * winRate / 100), KillDeath = kd, Headshots = headshots };

    /// <summary>The Steam account the preview seeds for person <paramref name="index"/>.</summary>
    public static string SteamId(int index) => (76561198000100000L + index).ToString(CultureInfo.InvariantCulture);

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri;
        if (uri is null || uri.Host != "open.faceit.com")
            return base.SendAsync(request, cancellationToken);
        string path = Uri.UnescapeDataString(uri.AbsolutePath);
        var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
        if (path == "/data/v4/players" && Players.FirstOrDefault(item => SteamId(item.Key) == query["game_player_id"]).Value is { } found)
            return Task.FromResult(Json(Player(found)));
        if (path == "/data/v4/matches/" + Room)
            return Task.FromResult(Json(new JsonObject
            {
                ["match_id"] = Room, ["status"] = "VOTING",
                ["teams"] = new JsonObject { ["faction1"] = Team("team_tapko", Opponents), ["faction2"] = Team("team_kateryna_clutch", Players.Values.Append(Friend)) },
                ["voting"] = new JsonObject
                {
                    ["map"] = new JsonObject
                    {
                        ["entities"] = new JsonArray(((string[])["de_ancient", "de_anubis", "de_cache", "de_dust2", "de_inferno", "de_mirage", "de_nuke"])
                            .Select(map => (JsonNode)new JsonObject { ["class_name"] = map }).ToArray())
                    }
                }
            }));
        if (path.EndsWith("/games/cs2/stats", StringComparison.Ordinal) && Players.FirstOrDefault(item => path.Split('/').Contains(item.Value.FaceitId)) is { Value: not null } player)
        {
            long from = long.TryParse(query["from"], NumberStyles.None, CultureInfo.InvariantCulture, out long first) ? first : 0;
            long to = long.TryParse(query["to"], NumberStyles.None, CultureInfo.InvariantCulture, out long last) ? last : long.MaxValue;
            return Task.FromResult(Json(new JsonObject
            {
                ["items"] = new JsonArray(Matches(player.Key, 0, DateTimeOffset.UtcNow).Where(match => match.FinishedAt.ToUnixTimeMilliseconds() is var at && at >= from && at <= to)
                    .Take(100).Select(match => (JsonNode)Match(match)).ToArray())
            }));
        }
        if (path.EndsWith("/stats/cs2", StringComparison.Ordinal) && ById(path) is { } stats)
            return Task.FromResult(Json(new JsonObject
            {
                ["lifetime"] = new JsonObject
                {
                    ["Matches"] = Text(stats.Matches), ["Win Rate %"] = Text(stats.WinRate), ["Average K/D Ratio"] = Text(stats.KillDeath),
                    ["Average Headshots %"] = Text(stats.Headshots), ["Wins"] = Text(stats.Wins), ["ADR"] = Text(stats.Adr),
                    ["Longest Win Streak"] = Text(stats.LongestStreak), ["Current Win Streak"] = Text(stats.CurrentStreak),
                    ["Recent Results"] = new JsonArray((stats.Recent ?? "").Select(result => (JsonNode)(result == 'W' ? "1" : "0")).ToArray())
                },
                ["segments"] = new JsonArray(stats.Maps.Select(map => (JsonNode)new JsonObject
                {
                    ["type"] = "Map", ["label"] = map.Name,
                    ["stats"] = new JsonObject
                    {
                        ["Matches"] = Text(map.Matches), ["Win Rate %"] = Text(map.WinRate), ["Wins"] = Text(map.Wins),
                        ["Average K/D Ratio"] = Text(map.KillDeath), ["Average Headshots %"] = Text(map.Headshots)
                    }
                }).ToArray())
            }));
        if (path.StartsWith("/data/v4/players/", StringComparison.Ordinal) && path.Count(letter => letter == '/') == 4 && ById(path) is { } single)
            return Task.FromResult(Json(Player(single)));
        if (path.EndsWith("/history", StringComparison.Ordinal))
            return Task.FromResult(Json(new JsonObject { ["items"] = new JsonArray() }));
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound) { Content = new StringContent("{}", Encoding.UTF8, "application/json") });
    }

    // FACEIT sends its numbers as strings.
    private static string? Text(double? value) => value?.ToString(CultureInfo.InvariantCulture);

    private static HttpResponseMessage Json(JsonNode body) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json")
    };
}
