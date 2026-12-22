using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>
/// OpenDota for the preview (<c>api.opendota.com</c>): a few seeded Steam accounts have a rank and a month of made-up
/// matches from one pool, so members of a group get games together. Other players aren't known. The hero list and the
/// rest of OpenDota pass through; without a network a short hero list answers.
/// </summary>
internal sealed class PreviewOpenDota : DelegatingHandler
{
    /// <summary>Preview people (by index) with a Dota 2 account: medal and stars, and the place on the leaderboard.</summary>
    public static readonly IReadOnlyList<(int Person, int RankTier, int? Leaderboard)> Players = [(0, 62, null), (1, 54, null), (3, 71, null), (4, 45, null), (7, 80, 912)];

    private const long FirstAccount = 76561198000100000L - 76561197960265728L, FirstMatch = 8_100_000_000L;
    private const int Ranked = 7, AllPick = 22, Turbo = 23, Pool = 60;
    private static readonly TimeSpan Every = TimeSpan.FromHours(11);

    /// <summary>Each player in <see cref="Players"/> has four of these as favourites, in order.</summary>
    internal static readonly (int Id, string Name, string Key)[] Heroes =
    [
        (8, "Juggernaut", "juggernaut"), (44, "Phantom Assassin", "phantom_assassin"), (1, "Anti-Mage", "antimage"), (41, "Faceless Void", "faceless_void"),
        (74, "Invoker", "invoker"), (11, "Shadow Fiend", "nevermore"), (17, "Storm Spirit", "storm_spirit"), (106, "Ember Spirit", "ember_spirit"),
        (129, "Mars", "mars"), (2, "Axe", "axe"), (104, "Legion Commander", "legion_commander"), (96, "Centaur Warrunner", "centaur"),
        (26, "Lion", "lion"), (86, "Rubick", "rubick"), (5, "Crystal Maiden", "crystal_maiden"), (27, "Shadow Shaman", "shadow_shaman"),
        (14, "Pudge", "pudge"), (22, "Zeus", "zuus"), (35, "Sniper", "sniper"), (9, "Mirana", "mirana")
    ];
    private static readonly string[] Strangers = ["Roshan's Cousin", "Mid or Feed", "Courier Killer", "Ward Enjoyer", "Pudge Main", "Tango Trader", "No Buyback", "Smoke Gank", "Aegis Snatcher", "Rampage"];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri is not { Host: "api.opendota.com" } uri)
            return await base.SendAsync(request, cancellationToken);
        string[] parts = uri.AbsolutePath.Trim('/').Split('/');
        var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
        if (parts is ["api", "players", var account, ..])
            return Player(Number(account) - FirstAccount, parts.ElementAtOrDefault(3), query["lobby_type"] == "7", (int)Number(query["limit"] ?? "1000")) is { } answer
                ? Json(answer) : new HttpResponseMessage(HttpStatusCode.NotFound);
        if (parts is ["api", "matches", var match])
            return Json(Match(Number(match) - FirstMatch));
        try
        {
            return await base.SendAsync(request, cancellationToken);
        }
        catch (HttpRequestException) when (uri.AbsolutePath == "/api/constants/heroes")
        {
            return Json(new JsonObject(Heroes.Select(hero => KeyValuePair.Create(hero.Id.ToString(CultureInfo.InvariantCulture), (JsonNode?)new JsonObject
            {
                ["id"] = hero.Id, ["localized_name"] = hero.Name, ["img"] = $"/apps/dota2/images/dota_react/heroes/{hero.Key}.png"
            }))));
        }
    }

    private static JsonNode? Player(long person, string? part, bool ranked, int limit)
    {
        var (_, rankTier, leaderboard) = Players.FirstOrDefault(player => player.Person == person);
        if (rankTier == 0)
            return null;
        // The newest game first; a game's number comes from its time, so it is the same after a restart.
        long newest = DateTimeOffset.UtcNow.AddHours(-2).Ticks / Every.Ticks;
        var games = Enumerable.Range(0, Pool).Select(back => newest - back).Where(number => Plays(person, number) && (!ranked || Kind(number).Lobby == Ranked)).ToArray();
        return part switch
        {
            null => new JsonObject
            {
                ["rank_tier"] = rankTier, ["leaderboard_rank"] = leaderboard, ["profile"] = new JsonObject { ["account_id"] = FirstAccount + person, ["personaname"] = "PreviewPlayer" + person }
            },
            "wl" => new JsonObject { ["win"] = games.Count(RadiantWon), ["lose"] = games.Count(number => !RadiantWon(number)) },
            "heroes" => new JsonArray(games.GroupBy(number => Hero(person, number).Id).Select(hero => (JsonNode)new JsonObject
            {
                ["hero_id"] = hero.Key, ["games"] = hero.Count(), ["win"] = hero.Count(RadiantWon)
            }).ToArray()),
            "peers" => new JsonArray(Players.Where(other => other.Person != person).Select(other => (JsonNode)new JsonObject
            {
                ["account_id"] = FirstAccount + other.Person, ["with_games"] = games.Count(number => Plays(other.Person, number)),
                ["with_win"] = games.Count(number => Plays(other.Person, number) && RadiantWon(number))
            }).ToArray()),
            "matches" => new JsonArray(games.Take(limit).Select(number =>
            {
                var line = Line(person, number);
                line["match_id"] = FirstMatch + number;
                line["start_time"] = Started(number);
                line["duration"] = Seconds(number);
                line["radiant_win"] = RadiantWon(number);
                line["game_mode"] = Kind(number).Mode;
                line["lobby_type"] = Kind(number).Lobby;
                line["lane_role"] = person switch { 1 => 2, 3 => 3, _ => 1 };
                line["party_size"] = Players.Count(player => Plays(player.Person, number));
                return (JsonNode)line;
            }).ToArray()),
            _ => null
        };
    }

    /// <summary>The whole match: the preview's players are Radiant, and strangers fill both sides.</summary>
    private static JsonObject Match(long number)
    {
        var lines = Players.Where(player => Plays(player.Person, number)).Select(player =>
        {
            var line = Line(player.Person, number);
            line["account_id"] = FirstAccount + player.Person;
            line["personaname"] = "PreviewPlayer" + player.Person;
            return line;
        }).ToList();
        var taken = lines.Select(line => (int)line["hero_id"]!).ToHashSet();
        var free = Heroes.Where(hero => !taken.Contains(hero.Id)).ToArray();
        for (int index = 0; lines.Count < 10; index++)
        {
            var line = Line(100 + index, number);
            line["hero_id"] = free[index].Id;
            line["player_slot"] = lines.Count < 5 ? lines.Count : 123 + lines.Count;
            // Every fourth keeps their profile private.
            if (index % 4 != 3)
            {
                line["account_id"] = 900_000 + index;
                line["personaname"] = Strangers[(int)((number + index) % Strangers.Length)];
            }
            lines.Add(line);
        }
        int Kills(bool radiant) => lines.Where(line => (int)line["player_slot"]! < 128 == radiant).Sum(line => (int)line["kills"]!);
        return new JsonObject
        {
            ["match_id"] = FirstMatch + number, ["start_time"] = Started(number), ["duration"] = Seconds(number), ["radiant_win"] = RadiantWon(number),
            ["radiant_score"] = Kills(true), ["dire_score"] = Kills(false), ["game_mode"] = Kind(number).Mode, ["lobby_type"] = Kind(number).Lobby,
            ["players"] = new JsonArray(lines.ToArray<JsonNode>())
        };
    }

    private static JsonObject Line(long person, long number)
    {
        int seed = (int)((person * 7919 + number * 104_729) % 100_003);
        return new JsonObject
        {
            ["hero_id"] = Hero(person, number).Id, ["player_slot"] = Slot(person), ["kills"] = 2 + seed % 13, ["deaths"] = 1 + seed / 7 % 9, ["assists"] = 4 + seed / 3 % 17,
            ["gold_per_min"] = 380 + seed % 300, ["xp_per_min"] = 450 + seed % 350, ["level"] = 17 + seed % 13, ["net_worth"] = 11_000 + seed % 17_000,
            ["last_hits"] = 60 + seed % 280, ["denies"] = seed % 21, ["hero_damage"] = 9_000 + seed % 29_000, ["tower_damage"] = seed % 9_000, ["hero_healing"] = seed % 4_000
        };
    }

    private static int Slot(long person) => Math.Max(0, Players.ToList().FindIndex(player => player.Person == person));
    private static (int Id, string Name, string Key) Hero(long person, long number) => Heroes[Slot(person) * 4 + (int)(number * number % 7 % 4)];
    /// <summary>Two of every three games.</summary>
    private static bool Plays(long person, long number) => (person + number) % 3 != 0;
    private static bool RadiantWon(long number) => number % 5 is 0 or 1 or 3;
    private static int Seconds(long number) => 1500 + (int)(number * 397 % 1500);
    private static long Started(long number) => new DateTimeOffset(number * Every.Ticks, TimeSpan.Zero).ToUnixTimeSeconds();
    private static (int Lobby, int Mode) Kind(long number) => (number % 4) switch { 1 => (0, AllPick), 3 => (0, Turbo), _ => (Ranked, AllPick) };
    private static long Number(string text) => long.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out long number) ? number : 0;

    private static HttpResponseMessage Json(JsonNode body) => new(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
}
