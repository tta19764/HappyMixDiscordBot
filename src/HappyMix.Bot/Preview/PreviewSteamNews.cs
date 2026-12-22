using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>
/// Steam's news list for the preview: made-up posts of every kind for any game, at most
/// three weeks old when the preview starts. Every other request passes through.
/// </summary>
internal sealed class PreviewSteamNews : DelegatingHandler
{
    private static readonly DateTimeOffset Start = DateTimeOffset.UtcNow;

    private static readonly (string Title, double Days, string Feed, string Label, string[] Tags)[] Posts =
    [
        ("Small update: fixes for crashes and matchmaking", 1.2, Official, "Community Announcements", ["patchnotes"]),
        ("The winter event has begun", 3.5, Official, "Community Announcements", []),
        ("Everything new in this month's update, explained", 4.1, "PC Gamer", "PC Gamer", []),
        ("Balance changes and a reworked map", 8.3, Official, "Community Announcements", ["patchnotes"]),
        ("Players found the secret nobody was meant to see", 11, "PCGamesN", "PCGamesN", []),
        ("What we are working on next", 16.4, Official, "Community Announcements", [])
    ];

    private const string Official = "steam_community_announcements";

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri is not { Host: "api.steampowered.com" } uri || !uri.AbsolutePath.StartsWith("/ISteamNews/", StringComparison.Ordinal))
            return base.SendAsync(request, cancellationToken);
        var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
        long app = long.TryParse(query["appid"], NumberStyles.None, CultureInfo.InvariantCulture, out long id) ? id : 0;
        // Each game is a few hours off the others, so the list mixes them.
        double shift = app % 7 * 0.6;
        var body = new JsonObject
        {
            ["appnews"] = new JsonObject
            {
                ["appid"] = app,
                ["newsitems"] = query["enddate"] is not null ? new JsonArray() : new JsonArray(Posts.Select((post, index) => (JsonNode)new JsonObject
                {
                    ["gid"] = $"{app}-{index}", ["title"] = post.Title, ["url"] = $"https://store.steampowered.com/news/app/{app}", ["date"] = Start.AddDays(-post.Days - shift).ToUnixTimeSeconds(),
                    ["feedname"] = post.Feed, ["feedlabel"] = post.Label, ["feed_type"] = post.Feed == Official ? 1 : 0, ["tags"] = new JsonArray(post.Tags.Select(tag => (JsonNode)tag).ToArray())
                }).ToArray())
            }
        };
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json"), RequestMessage = request });
    }
}
