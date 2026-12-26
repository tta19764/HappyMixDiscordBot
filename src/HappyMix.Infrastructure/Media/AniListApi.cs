using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace HappyMix.Infrastructure.Media;

/// <summary>AniList allows so many questions a minute (30 to 90); this one was too much.</summary>
internal sealed class AniListBusyException(TimeSpan wait) : HttpRequestException("AniList asked to wait.", null, HttpStatusCode.TooManyRequests)
{
    public TimeSpan Wait { get; } = wait;
}

/// <summary>AniList's public GraphQL API: https://docs.anilist.co. It needs no key.</summary>
internal static class AniListApi
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task<JsonDocument> AskAsync(HttpClient client, string query, object? variables, CancellationToken cancellationToken)
    {
        using var response = await client.PostAsJsonAsync("https://graphql.anilist.co", new { query, variables }, Json, cancellationToken);
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
            throw new AniListBusyException(response.Headers.RetryAfter?.Delta ?? TimeSpan.FromMinutes(1));
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        return await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
    }
}
