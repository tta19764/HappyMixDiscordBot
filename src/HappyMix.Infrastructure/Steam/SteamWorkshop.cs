using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Barotrauma;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Steam;

/// <summary>
/// Barotrauma's mods in the Steam Workshop. Titles, pictures, sizes and collections need no key; with
/// <c>Steam:ApiKey</c> the authors' names and the mods that a mod needs are known too.
/// </summary>
internal sealed partial class SteamWorkshop(IHttpClientFactory clients, IConfiguration configuration, ISteamDirectory directory, ILogger<SteamWorkshop> logger) : IWorkshop
{
    private const string Api = "https://api.steampowered.com/";
    private const int GameId = 602960, Batch = 100;
    private static readonly TimeSpan Pause = TimeSpan.FromMinutes(2);
    private long silentUntil;

    /// <summary>After a silence nobody waits for Steam for a while.</summary>
    private bool Silent => Environment.TickCount64 < Interlocked.Read(ref silentUntil);

    public async Task<IReadOnlyList<WorkshopMod>?> ModsAsync(IReadOnlyCollection<string> ids, CancellationToken cancellationToken)
    {
        if (Silent)
            return null;
        var mods = new List<WorkshopMod>();
        try
        {
            using var client = clients.CreateClient(SteamDirectory.HttpClientName);
            foreach (string[] batch in ids.Chunk(Batch))
            {
                using var answer = await AskAsync(client, "ISteamRemoteStorage/GetPublishedFileDetails/v1/", "itemcount", batch, cancellationToken);
                foreach (var item in answer.RootElement.GetProperty("response").GetProperty("publishedfiledetails").EnumerateArray())
                    if (Read(item) is { } mod)
                        mods.Add(mod);
            }
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException && !cancellationToken.IsCancellationRequested)
        {
            Interlocked.Exchange(ref silentUntil, Environment.TickCount64 + (long)Pause.TotalMilliseconds);
            LogFailed(logger, "mods", error);
            return null;
        }
        var authors = await directory.GetPersonasAsync(mods.Select(mod => mod.AuthorId).OfType<string>().Distinct().ToArray(), cancellationToken);
        var needs = await NeedsAsync(mods.Where(mod => !mod.Gone).Select(mod => mod.Id).ToArray(), cancellationToken);
        return mods.Select(mod => mod with
        {
            Author = mod.AuthorId is { } author ? authors.GetValueOrDefault(author)?.Name : null,
            Needs = needs.GetValueOrDefault(mod.Id) ?? []
        }).ToArray();
    }

    public async Task<IReadOnlyDictionary<string, IReadOnlyList<string>>?> CollectionsAsync(IReadOnlyCollection<string> ids, CancellationToken cancellationToken)
    {
        var found = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        if (Silent)
            return null;
        try
        {
            using var client = clients.CreateClient(SteamDirectory.HttpClientName);
            foreach (string[] batch in ids.Chunk(Batch))
            {
                using var answer = await AskAsync(client, "ISteamRemoteStorage/GetCollectionDetails/v1/", "collectioncount", batch, cancellationToken);
                foreach (var item in answer.RootElement.GetProperty("response").GetProperty("collectiondetails").EnumerateArray())
                    if (Number(item, "result") == 1 && item.TryGetProperty("children", out var children))
                        // Type 2 is a collection in the collection.
                        found[Text(item, "publishedfileid")!] = children.EnumerateArray().Where(child => Number(child, "filetype") == 0)
                            .OrderBy(child => Number(child, "sortorder")).Select(child => Text(child, "publishedfileid")).OfType<string>().ToArray();
            }
            return found;
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException && !cancellationToken.IsCancellationRequested)
        {
            Interlocked.Exchange(ref silentUntil, Environment.TickCount64 + (long)Pause.TotalMilliseconds);
            LogFailed(logger, "collections", error);
            return null;
        }
    }

    /// <summary>Best effort: without a key or an answer nothing is said about it.</summary>
    private async Task<Dictionary<string, IReadOnlyList<string>>> NeedsAsync(string[] ids, CancellationToken cancellationToken)
    {
        var needs = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        if (configuration["Steam:ApiKey"] is not { Length: > 0 } key || ids.Length == 0)
            return needs;
        try
        {
            using var client = clients.CreateClient(SteamDirectory.HttpClientName);
            foreach (string[] batch in ids.Chunk(Batch))
            {
                string list = string.Concat(batch.Select((id, index) => $"&publishedfileids%5B{index}%5D={id}"));
                using var answer = JsonDocument.Parse(await client.GetStringAsync($"{Api}IPublishedFileService/GetDetails/v1/?key={Uri.EscapeDataString(key)}&includechildren=true{list}", cancellationToken));
                if (!answer.RootElement.GetProperty("response").TryGetProperty("publishedfiledetails", out var items))
                    continue;
                foreach (var item in items.EnumerateArray())
                    if (Text(item, "publishedfileid") is { } id && item.TryGetProperty("children", out var children))
                        needs[id] = children.EnumerateArray().Select(child => Text(child, "publishedfileid")).OfType<string>().ToArray();
            }
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException && !cancellationToken.IsCancellationRequested)
        {
            // The address has the key in it, so the error isn't logged whole.
            LogNeedsFailed(logger, error.GetType().Name);
        }
        return needs;
    }

    private static async Task<JsonDocument> AskAsync(HttpClient client, string method, string count, string[] ids, CancellationToken cancellationToken)
    {
        using var form = new FormUrlEncodedContent([new(count, ids.Length.ToString(CultureInfo.InvariantCulture)), .. ids.Select((id, index) => new KeyValuePair<string, string>($"publishedfileids[{index}]", id))]);
        using var answer = await client.PostAsync(new Uri(Api + method), form, cancellationToken);
        answer.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await answer.Content.ReadAsStringAsync(cancellationToken));
    }

    /// <summary>Null for something of another game.</summary>
    internal static WorkshopMod? Read(JsonElement item)
    {
        string id = Text(item, "publishedfileid") ?? "";
        if (Number(item, "result") != 1)
            return new WorkshopMod(id, id, "", null, 0, DateTimeOffset.UnixEpoch, null, null, [], [], true);
        if (Number(item, "consumer_app_id") != GameId)
            return null;
        string? picture = Text(item, "preview_url");
        return new WorkshopMod(id, Text(item, "title") is { Length: > 0 } title ? title : id, ModRules.About(Text(item, "description")),
            Uri.TryCreate(picture, UriKind.Absolute, out var address) && address.Scheme == Uri.UriSchemeHttps ? picture : null, Number(item, "file_size"),
            DateTimeOffset.FromUnixTimeSeconds(Number(item, "time_updated")), Text(item, "creator"), null,
            item.TryGetProperty("tags", out var tags) ? tags.EnumerateArray().Select(tag => Text(tag, "tag")).OfType<string>().Take(8).ToArray() : [], [], Number(item, "banned") == 1);
    }

    private static string? Text(JsonElement item, string name) => item.TryGetProperty(name, out var value) ? value.ValueKind == JsonValueKind.String ? value.GetString() : value.GetRawText() : null;

    /// <summary>Steam writes some numbers as text.</summary>
    private static long Number(JsonElement item, string name) => long.TryParse(Text(item, name), NumberStyles.Integer, CultureInfo.InvariantCulture, out long value) ? value : 0;

    [LoggerMessage(Level = LogLevel.Warning, Message = "The Steam Workshop didn't answer about {What}")]
    private static partial void LogFailed(ILogger logger, string what, Exception error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The Steam Workshop didn't say which mods others need: {Error}")]
    private static partial void LogNeedsFailed(ILogger logger, string error);
}
