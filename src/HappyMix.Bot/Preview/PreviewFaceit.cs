using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using HappyMix.Application.Abstractions.Stats;

namespace HappyMix.Bot.Preview;

/// <summary>
/// FACEIT's Data API for the preview (<c>open.faceit.com</c>): a few seeded Steam accounts have a made-up CS2 account
/// with level, Elo, lifetime stats and maps; everyone else has none, and match history is empty. Every other request
/// passes through.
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
            return Task.FromResult(Json(new JsonObject
            {
                ["player_id"] = found.FaceitId, ["nickname"] = found.Nickname,
                ["country"] = found.Country?.ToLowerInvariant(),
                ["games"] = new JsonObject { ["cs2"] = new JsonObject { ["skill_level"] = found.Level, ["faceit_elo"] = found.Elo, ["region"] = found.Region } }
            }));
        if (path.EndsWith("/stats/cs2", StringComparison.Ordinal) && Players.Values.FirstOrDefault(item => path.Contains(item.FaceitId, StringComparison.Ordinal)) is { } stats)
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
