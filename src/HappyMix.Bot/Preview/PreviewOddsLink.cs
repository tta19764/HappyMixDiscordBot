using System.Net;
using System.Text;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>OddsLink for the preview: made-up coefficients of the sample series that haven't started. Every other request passes through.</summary>
internal sealed class PreviewOddsLink : DelegatingHandler
{
    private static readonly DateTimeOffset Start = DateTimeOffset.UtcNow;

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri is not { Host: "oddslink.app" } uri)
            return base.SendAsync(request, cancellationToken);
        var body = uri.AbsolutePath.Contains("/cs2/", StringComparison.Ordinal)
            ? new JsonArray(Fixture("FUT", "Vitality", 5, 3.4m, 1.32m))
            : new JsonArray(Fixture("NAVI", "Tundra Esports", 22, 2.65m, 1.48m));
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") });
    }

    private static JsonObject Fixture(string home, string away, double hours, decimal homePays, decimal awayPays) => new()
    {
        ["home_team"] = home, ["away_team"] = away, ["commence_time"] = Start.AddHours(hours).ToString("O"),
        ["bookmakers"] = new JsonArray(new[] { -0.03m, 0, 0.05m }.Select(more => (JsonNode)new JsonObject
        {
            ["markets"] = new JsonArray(new JsonObject
            {
                ["key"] = "h2h",
                ["outcomes"] = new JsonArray(new JsonObject { ["name"] = home, ["price"] = homePays + more }, new JsonObject { ["name"] = away, ["price"] = awayPays + more })
            })
        }).ToArray())
    };
}
