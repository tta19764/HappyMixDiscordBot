using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>
/// The Riot API for the preview: requests to *.api.riotgames.com (and Data Dragon's champion list) are answered here
/// with made-up but steady data, so linking Riot accounts and the League of Legends cards work without a key or network.
/// Any Riot ID links, except a name starting with "nobody" (to see "not found"). Accounts share matches from one pool,
/// so members of a group get games together. Every other request passes through.
/// </summary>
internal sealed class PreviewRiot : DelegatingHandler
{
    private const string Version = "14.24.1";
    private static readonly DateTimeOffset Start = DateTimeOffset.UtcNow;
    /// <summary>The accounts the preview links to its people (by index).</summary>
    public static readonly IReadOnlyList<(int Person, string RiotId)> Linked =
    [
        (0, "HappyMid#EUW"), (0, "MixSmurf#EUW"), (2, "JungleDiff#EUW"), (5, "Supportive#EUW"), (6, "BotLaneKing#EUW"), (3, "Ancient#EUW"), (10, "Roshan#EUW")
    ];
    /// <summary>The linked accounts and those asked about so far, puuid to Riot ID: a match lists every one of them that played it.</summary>
    private static readonly ConcurrentDictionary<string, string> Known = new(
        Linked.Select(item => KeyValuePair.Create(PuuidOf(item.RiotId.Split('#')[0], item.RiotId.Split('#')[1]), item.RiotId)), StringComparer.Ordinal);
    /// <summary>Riot IDs of the strangers that fill each match up to five players a side.</summary>
    private static readonly string[] Strangers =
    [
        "Faker Fan#KR1", "Baron Steal#EUW", "Mid Or Feed#EUW", "Ward Bot#EUNE", "Tilted Toaster#EUW", "Flash On D#NA1",
        "Penta Hunter#EUW", "Gank Plz#EUW", "Poro Lover#EUW", "Lucky Smite#TR1", "Dragon Soul#EUW", "No Flash#EUW"
    ];

    private static readonly (int Id, string Key, string Name)[] Champions =
    [
        (103, "Ahri", "Ahri"), (222, "Jinx", "Jinx"), (64, "LeeSin", "Lee Sin"), (412, "Thresh", "Thresh"), (157, "Yasuo", "Yasuo"),
        (62, "MonkeyKing", "Wukong"), (89, "Leona", "Leona"), (51, "Caitlyn", "Caitlyn"), (238, "Zed", "Zed"), (122, "Darius", "Darius"),
        (99, "Lux", "Lux"), (11, "MasterYi", "Master Yi")
    ];
    private static readonly int[] Icons = [588, 4568, 5367, 29, 1];
    private static readonly string[] Positions = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
    private static readonly string[] Tiers = ["SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "GOLD", "MASTER"];
    private static readonly string[] Divisions = ["IV", "III", "II", "I"];
    private static readonly int[] Queues = [420, 420, 420, 440, 400, 450, 420, 1700, 420, 440];
    private static readonly int[] Items = [3031, 3006, 3087, 3046, 3094, 3036, 3363, 6672, 3153, 3071, 3742, 3047, 3157, 3020, 3089, 3364];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri;
        if (uri is null)
            return base.SendAsync(request, cancellationToken);
        if (uri.Host == "ddragon.leagueoflegends.com" && uri.AbsolutePath.EndsWith(".json", StringComparison.Ordinal))
            return Task.FromResult(uri.AbsolutePath.EndsWith("versions.json", StringComparison.Ordinal)
                ? Json(new JsonArray(Version, "14.23.1"))
                : Json(new JsonObject { ["data"] = new JsonObject(Champions.Select(champion => KeyValuePair.Create(champion.Key, (JsonNode?)new JsonObject
                {
                    ["id"] = champion.Key, ["key"] = champion.Id.ToString(System.Globalization.CultureInfo.InvariantCulture), ["name"] = champion.Name
                }))) }));
        if (!uri.Host.EndsWith(".api.riotgames.com", StringComparison.OrdinalIgnoreCase))
            return base.SendAsync(request, cancellationToken);
        return Task.FromResult(Answer(Uri.UnescapeDataString(uri.AbsolutePath), uri.Query));
    }

    private static HttpResponseMessage Answer(string path, string query)
    {
        string[] parts = path.Trim('/').Split('/');
        if (path.StartsWith("/riot/account/v1/accounts/by-riot-id/", StringComparison.Ordinal) && parts.Length >= 7)
        {
            string name = parts[5], tag = parts[6];
            if (name.StartsWith("nobody", StringComparison.OrdinalIgnoreCase))
                return new HttpResponseMessage(HttpStatusCode.NotFound);
            string puuid = PuuidOf(name, tag);
            Known[puuid] = name + "#" + tag.ToUpperInvariant();
            return Json(new JsonObject { ["puuid"] = puuid, ["gameName"] = name, ["tagLine"] = tag.ToUpperInvariant() });
        }
        string puuidPart = parts.Length > 0 ? parts[^1] : "";
        if (path.Contains("/summoners/by-puuid/", StringComparison.Ordinal))
        {
            Known.TryAdd(puuidPart, RiotIdOf(puuidPart));
            int seed = Seed(puuidPart);
            return Json(new JsonObject { ["puuid"] = puuidPart, ["summonerLevel"] = 40 + seed % 500, ["profileIconId"] = Icons[seed % Icons.Length] });
        }
        if (path.Contains("/league/v4/entries/by-puuid/", StringComparison.Ordinal))
        {
            int seed = Seed(puuidPart);
            var entries = new JsonArray();
            if (seed % 5 != 0)
                entries.Add(Rank("RANKED_SOLO_5x5", seed));
            if (seed % 3 == 0)
                entries.Add(Rank("RANKED_FLEX_SR", seed / 7));
            return Json(entries);
        }
        if (path.Contains("/champion-mastery/v4/champion-masteries/by-puuid/", StringComparison.Ordinal))
        {
            string puuid = parts[^2];
            int seed = Seed(puuid);
            return Json(new JsonArray(Enumerable.Range(0, 5).Select(index => (JsonNode)new JsonObject
            {
                ["championId"] = Champions[(seed + index * 5) % Champions.Length].Id,
                ["championLevel"] = Math.Max(1, 10 + seed % 30 - index * 4),
                ["championPoints"] = (5 - index) * (40_000 + seed % 90_000),
                ["lastPlayTime"] = Start.AddDays(-index * 3).ToUnixTimeMilliseconds()
            }).ToArray()));
        }
        if (path.EndsWith("/ids", StringComparison.Ordinal) && path.Contains("/matches/by-puuid/", StringComparison.Ordinal))
        {
            // "queue=450" asks for ARAM matches only.
            var played = MatchesOf(parts[^2]);
            if (query.Contains("queue=450", StringComparison.Ordinal))
                played = played.Where(index => Queues[index % Queues.Length] == 450);
            return Json(new JsonArray(played.Take(10).Select(index => (JsonNode)MatchId(index)).ToArray()));
        }
        if (path.Contains("/match/v5/matches/", StringComparison.Ordinal) && int.TryParse(puuidPart.Split('_')[^1], out int number))
            return Json(Match(puuidPart, number - 7_000_000));
        return new HttpResponseMessage(HttpStatusCode.NotFound);
    }

    /// <summary>A Riot ID back from a preview puuid (accounts linked before a restart), like preview-happymid-euw to happymid#EUW.</summary>
    private static string RiotIdOf(string puuid)
    {
        string rest = puuid.StartsWith("preview-", StringComparison.Ordinal) ? puuid["preview-".Length..] : puuid;
        int dash = rest.LastIndexOf('-');
        return dash > 0 ? rest[..dash] + "#" + rest[(dash + 1)..].ToUpperInvariant() : rest;
    }

    private static string PuuidOf(string name, string tag) => "preview-" + name.ToLowerInvariant().Replace(' ', '-') + "-" + tag.ToLowerInvariant();

    /// <summary>A steady number from text (FNV-1a), the same on every run.</summary>
    private static int Seed(string text)
    {
        uint hash = 2166136261;
        foreach (char letter in text)
            hash = (hash ^ letter) * 16777619;
        return (int)(hash & 0x7fffffff);
    }

    private static string MatchId(int index) => $"EUW1_{7_000_000 + index}";

    /// <summary>The pool indexes an account played, newest first: two of every three of the last 30, chosen by the puuid.</summary>
    private static IEnumerable<int> MatchesOf(string puuid)
    {
        int seed = Seed(puuid);
        return Enumerable.Range(0, 30).Where(index => (seed + index) % 3 != 0);
    }

    private static JsonObject Rank(string queue, int seed)
    {
        string tier = Tiers[seed % Tiers.Length];
        int wins = 20 + seed % 120, losses = 15 + seed / 3 % 110;
        return new JsonObject
        {
            ["queueType"] = queue, ["tier"] = tier, ["rank"] = tier == "MASTER" ? "I" : Divisions[seed / 11 % 4], ["leaguePoints"] = seed % 100,
            ["wins"] = wins, ["losses"] = losses, ["hotStreak"] = seed % 4 == 0
        };
    }

    /// <summary>
    /// One pool match: every known account that played it, on the same team unless the match number says otherwise, and
    /// strangers filling both teams up to five.
    /// </summary>
    private static JsonObject Match(string matchId, int index)
    {
        bool blueWon = index % 5 is 0 or 1 or 3;
        int queue = Queues[index % Queues.Length];
        int duration = index == 7 ? 200 : 1300 + index * 37 % 900;
        var known = Known.Keys.Where(puuid => MatchesOf(puuid).Contains(index)).Take(5).ToArray();
        var teams = known.Select((puuid, slot) => (Puuid: puuid, RiotId: Known[puuid], Team: index % 11 == 4 && slot % 2 == 1 ? 200 : 100)).ToList();
        for (int stranger = 0; teams.Count < 10; stranger++)
        {
            int team = teams.Count(player => player.Team == 100) < 5 ? 100 : 200;
            string riotId = Strangers[(index * 5 + stranger) % Strangers.Length];
            teams.Add(($"preview-stranger-{index}-{stranger}", riotId, team));
        }
        var list = new JsonArray();
        foreach (var ((puuid, riotId, team), slot) in teams.Select((player, slot) => (player, slot)))
        {
            int seed = Seed(puuid + matchId);
            string[] name = riotId.Split('#');
            var champion = Champions[(index * 7 + slot) % Champions.Length];
            var player = new JsonObject
            {
                ["puuid"] = puuid, ["riotIdGameName"] = name[0], ["riotIdTagline"] = name.Length > 1 ? name[1] : "", ["championId"] = champion.Id, ["championName"] = champion.Key, ["teamId"] = team,
                ["win"] = team == 100 ? blueWon : !blueWon, ["kills"] = seed % 14, ["deaths"] = 1 + seed / 7 % 9, ["assists"] = seed / 3 % 17,
                ["totalMinionsKilled"] = queue == 450 ? 40 + seed % 30 : 120 + seed % 120, ["neutralMinionsKilled"] = seed % 4 == 0 ? 90 : 4,
                ["visionScore"] = 8 + seed % 50, ["goldEarned"] = 8000 + seed % 7000, ["totalDamageDealtToChampions"] = 9000 + seed % 25000,
                ["teamPosition"] = queue is 450 or 1700 ? "" : Positions[(Seed(puuid) + slot) % Positions.Length]
            };
            for (int item = 0; item < 7; item++)
                player["item" + item] = item == 6 ? 3364 : (seed >> item) % 6 == 0 ? 0 : Items[(seed + item * 3) % Items.Length];
            list.Add(player);
        }
        long started = Start.AddHours(-3 - index * 9).ToUnixTimeMilliseconds();
        return new JsonObject
        {
            ["metadata"] = new JsonObject { ["matchId"] = matchId },
            ["info"] = new JsonObject
            {
                ["gameStartTimestamp"] = started, ["gameEndTimestamp"] = started + duration * 1000L, ["gameDuration"] = duration, ["queueId"] = queue,
                ["participants"] = list
            }
        };
    }

    private static HttpResponseMessage Json(JsonNode body) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json")
    };
}
