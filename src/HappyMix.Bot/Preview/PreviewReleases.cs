using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace HappyMix.Bot.Preview;

/// <summary>
/// When the titles on the preview's watchlists come out: made-up dates around the start for its two series, and for anime
/// what <see cref="PreviewAniList"/> says on the Anime page. Every other request passes through.
/// </summary>
internal sealed class PreviewReleases : DelegatingHandler
{
    private static readonly DateTimeOffset Start = DateTimeOffset.UtcNow;

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri is { Host: "api.tvmaze.com" } address && address.Query.Contains("embed[]=episodes", StringComparison.Ordinal)
            && Series(address.Segments[^1]) is { } series)
            return Answer(request, series);
        if (request is not { RequestUri.Host: "graphql.anilist.co", Content: { } content })
            return await base.SendAsync(request, cancellationToken);
        using var asked = JsonDocument.Parse(await content.ReadAsStringAsync(cancellationToken));
        string query = asked.RootElement.GetProperty("query").GetString() ?? "";
        if (!query.Contains("id_in: $ids", StringComparison.Ordinal) && !query.Contains("mediaId_in: $ids", StringComparison.Ordinal))
            return await base.SendAsync(request, cancellationToken);
        int[] ids = asked.RootElement.GetProperty("variables").GetProperty("ids").EnumerateArray().Select(id => id.GetInt32()).ToArray();
        // The Anime page's own schedule and titles.
        var schedule = (await AskAsync("airingSchedules(airingAt_greater: $from, airingAt_lesser: $to)", cancellationToken))?["airingSchedules"]?.AsArray() ?? [];
        var coming = (await AskAsync("media(status: NOT_YET_RELEASED)", cancellationToken))?["media"]?.AsArray() ?? [];
        bool Wanted(JsonNode? title) => title?["id"] is { } id && ids.Contains(id.GetValue<int>());
        var found = query.Contains("mediaId_in", StringComparison.Ordinal)
            ? new JsonObject
            {
                ["airingSchedules"] = new JsonArray([.. schedule.Where(item => Wanted(item?["media"])).Select(item => new JsonObject
                {
                    ["mediaId"] = item!["media"]!["id"]!.DeepClone(), ["episode"] = item["episode"]!.DeepClone(), ["airingAt"] = item["airingAt"]!.DeepClone()
                })])
            }
            : new JsonObject
            {
                ["media"] = new JsonArray([.. schedule.Select(item => item?["media"]).Concat(coming).Where(Wanted).DistinctBy(item => item!["id"]!.GetValue<int>()).Select(item => item!.DeepClone())])
            };
        found["pageInfo"] = new JsonObject { ["hasNextPage"] = false };
        return Answer(request, new JsonObject { ["data"] = new JsonObject { ["Page"] = found } });

        async Task<JsonNode?> AskAsync(string question, CancellationToken cancellation)
        {
            using var other = new HttpRequestMessage(HttpMethod.Post, request.RequestUri) { Content = JsonContent.Create(new { query = question, variables = new { page = 1 } }) };
            using var answer = await base.SendAsync(other, cancellation);
            return JsonNode.Parse(await answer.Content.ReadAsStringAsync(cancellation))?["data"]?["Page"];
        }
    }

    /// <summary>The Last of Us comes out weekly at an hour, with a season after it; a season of Arcane comes out all at once.</summary>
    private static JsonObject? Series(string id) => id switch
    {
        "46562" => Show(Enumerable.Range(0, 6).Select(number => Episode(3, number + 1, (number - 1) * 7, "21:00")), (4, 45)),
        "55138" => Show(Enumerable.Range(1, 9).Select(number => Episode(3, number, 2, "")), null),
        _ => null
    };

    private static JsonObject Show(IEnumerable<JsonObject> episodes, (int Number, int Days)? season) => new()
    {
        ["status"] = "Running",
        ["_embedded"] = new JsonObject
        {
            ["episodes"] = new JsonArray([.. episodes]),
            ["seasons"] = season is { } next ? new JsonArray(new JsonObject { ["number"] = next.Number, ["premiereDate"] = Day(next.Days) }) : new JsonArray()
        }
    };

    private static JsonObject Episode(int season, int number, int days, string time) => new()
    {
        ["season"] = season, ["number"] = number, ["airdate"] = Day(days), ["airtime"] = time, ["airstamp"] = Day(days) + (time.Length > 0 ? "T18:00:00+00:00" : "T12:00:00+00:00")
    };

    private static string Day(int days) => Start.AddDays(days).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static HttpResponseMessage Answer(HttpRequestMessage request, JsonObject body) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json"),
        RequestMessage = request
    };
}
