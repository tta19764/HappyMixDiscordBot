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
        [0] = new("preview-faceit-0", "oleh_one_tap", 7, 1580, 312, 52, 1.08, 47, [new("Mirage", 96, 55), new("Inferno", 71, 49)]),
        [1] = new("preview-faceit-1", "anna.awp", 9, 2140, 655, 57, 1.31, 41, [new("Dust2", 180, 60), new("Nuke", 122, 54)]),
        [3] = new("preview-faceit-3", "ihor_entry", 4, 960, 88, 45, 0.91, 52, [new("Ancient", 30, 47)]),
        [7] = new("preview-faceit-7", "kateryna_clutch", 10, 2610, 1204, 61, 1.44, 50, [new("Anubis", 340, 63), new("Mirage", 290, 59)])
    };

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
                ["games"] = new JsonObject { ["cs2"] = new JsonObject { ["skill_level"] = found.Level, ["faceit_elo"] = found.Elo } }
            }));
        if (path.EndsWith("/stats/cs2", StringComparison.Ordinal) && Players.Values.FirstOrDefault(item => path.Contains(item.FaceitId, StringComparison.Ordinal)) is { } stats)
            return Task.FromResult(Json(new JsonObject
            {
                ["lifetime"] = new JsonObject
                {
                    ["Matches"] = Text(stats.Matches), ["Win Rate %"] = Text(stats.WinRate), ["Average K/D Ratio"] = Text(stats.KillDeath),
                    ["Average Headshots %"] = Text(stats.Headshots)
                },
                ["segments"] = new JsonArray(stats.Maps.Select(map => (JsonNode)new JsonObject
                {
                    ["type"] = "Map", ["label"] = map.Name,
                    ["stats"] = new JsonObject { ["Matches"] = Text(map.Matches), ["Win Rate %"] = Text(map.WinRate) }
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
