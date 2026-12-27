using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Media;

/// <summary>
/// Hikka (https://api.hikka.io/docs) has Ukrainian titles and Shikimori (https://shikimori.io/api/doc) Russian ones; both take many
/// MyAnimeList ids at once and need no key. A name is kept for a month, and one that is missing is asked for again the next day.
/// </summary>
internal sealed partial class AnimeNameBook(IHttpClientFactory clients, IDbContextFactory<HappyMixDbContext> factory, IClock clock, ILogger<AnimeNameBook> logger) : IAnimeNames, IDisposable
{
    public const string HttpClientName = "anime-names";
    private const string CacheSource = "anime-names-1", CacheKey = "all";
    private const int MostLetters = 160;

    private static readonly TimeSpan Good = TimeSpan.FromDays(30), Missing = TimeSpan.FromDays(1), Rest = TimeSpan.FromMinutes(10), Patience = TimeSpan.FromMinutes(3);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>A name and when it was asked for; a null name means that the site had none.</summary>
    internal sealed record Name(string? Text, DateTimeOffset At);

    /// <param name="Most">Ids in one question.</param>
    private sealed class Site(string name, int most, Func<HttpClient, int[], CancellationToken, Task<Dictionary<int, string?>>> ask)
    {
        public string Name => name;
        public int Most => most;
        public Func<HttpClient, int[], CancellationToken, Task<Dictionary<int, string?>>> Ask => ask;
        public ConcurrentDictionary<int, Name> Names { get; set; } = new();
        public DateTimeOffset NotBefore { get; set; }
        public Task Asking { get; set; } = Task.CompletedTask;
    }

    private readonly Site _hikka = new("hikka", 500, AskHikkaAsync), _shikimori = new("shikimori", 50, AskShikimoriAsync);
    private readonly SemaphoreSlim _door = new(1, 1);
    private bool _read;

    /// <summary>How long a reader waits for new names.</summary>
    internal TimeSpan Wait { get; init; } = TimeSpan.FromSeconds(5);

    /// <summary>Between two questions to one site: Shikimori allows 90 a minute.</summary>
    internal TimeSpan Pause { get; init; } = TimeSpan.FromSeconds(1);

    public void Dispose() => _door.Dispose();

    public async Task<IReadOnlyDictionary<int, AnimeNames>> GetAsync(IReadOnlyCollection<int> malIds, CancellationToken cancellationToken)
    {
        int[] ids = malIds.Distinct().ToArray();
        Task asking;
        await _door.WaitAsync(cancellationToken);
        try
        {
            if (!_read)
            {
                await ReadAsync();
                _read = true;
            }
            asking = Task.WhenAll(Start(_hikka, ids), Start(_shikimori, ids));
        }
        finally
        {
            _door.Release();
        }
        await Task.WhenAny(asking, Task.Delay(Wait, cancellationToken));
        cancellationToken.ThrowIfCancellationRequested();
        return ids.Select(id => (id, names: new AnimeNames(_hikka.Names.GetValueOrDefault(id)?.Text, _shikimori.Names.GetValueOrDefault(id)?.Text)))
            .Where(item => item.names is not { Ukrainian: null, Russian: null }).ToDictionary(item => item.id, item => item.names);
    }

    private Task Start(Site site, int[] ids)
    {
        var now = clock.UtcNow;
        int[] due = ids.Where(id => !site.Names.TryGetValue(id, out var name) || now - name.At >= (name.Text is null ? Missing : Good)).ToArray();
        if (due.Length > 0 && site.Asking.IsCompleted && now >= site.NotBefore)
            site.Asking = Task.Run(() => AskAsync(site, due), CancellationToken.None);
        // Names that are only old needn't be waited for.
        return due.Any(id => !site.Names.ContainsKey(id)) ? site.Asking : Task.CompletedTask;
    }

    private async Task AskAsync(Site site, int[] due)
    {
        using var patience = new CancellationTokenSource(Patience);
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            bool first = true;
            foreach (int[] ids in due.Chunk(site.Most))
            {
                if (!first)
                    await Task.Delay(Pause, patience.Token);
                first = false;
                var found = await site.Ask(client, ids, patience.Token);
                var now = clock.UtcNow;
                foreach (int id in ids)
                    // A name that was known stays when the site has none now.
                    site.Names[id] = new Name(Short(found.GetValueOrDefault(id)) ?? site.Names.GetValueOrDefault(id)?.Text, now);
            }
        }
        catch (Exception error)
        {
            LogFailed(logger, site.Name, error.GetType().Name);
            site.NotBefore = clock.UtcNow + Rest;
        }
        try
        {
            await WriteAsync(site);
        }
        catch (Exception error)
        {
            // They are in memory, and will be asked for again after a restart.
            LogUnsaved(logger, site.Name, error.GetType().Name);
        }
    }

    private static string? Short(string? text) => text?.Trim() is not { Length: > 0 } name ? null : name.Length <= MostLetters ? name : name[..(MostLetters - 1)].TrimEnd() + "…";

    private static async Task<Dictionary<int, string?>> AskHikkaAsync(HttpClient client, int[] ids, CancellationToken cancellationToken)
    {
        using var response = await client.PostAsJsonAsync("https://api.hikka.io/integrations/mal/anime", new { mal_ids = ids }, Json, cancellationToken);
        response.EnsureSuccessStatusCode();
        // An id it doesn't know is a null in the list.
        return Names((await response.Content.ReadFromJsonAsync<JsonElement>(Json, cancellationToken)).EnumerateArray(), "mal_id", "title_ua");
    }

    private static async Task<Dictionary<int, string?>> AskShikimoriAsync(HttpClient client, int[] ids, CancellationToken cancellationToken)
    {
        string query = $"{{ animes(ids: \"{string.Join(',', ids)}\", limit: {ids.Length}) {{ malId russian }} }}";
        using var response = await client.PostAsJsonAsync("https://shikimori.io/api/graphql", new { query }, Json, cancellationToken);
        response.EnsureSuccessStatusCode();
        return Names((await response.Content.ReadFromJsonAsync<JsonElement>(Json, cancellationToken)).GetProperty("data").GetProperty("animes").EnumerateArray(), "malId", "russian");
    }

    private static Dictionary<int, string?> Names(IEnumerable<JsonElement> items, string id, string name)
    {
        var names = new Dictionary<int, string?>();
        foreach (var item in items.Where(item => item.ValueKind == JsonValueKind.Object))
            if (item.TryGetProperty(id, out var number) && int.TryParse(number.ToString(), NumberStyles.None, CultureInfo.InvariantCulture, out int mal))
                names[mal] = item.TryGetProperty(name, out var text) && text.ValueKind == JsonValueKind.String ? text.GetString() : null;
        return names;
    }

    private async Task ReadAsync()
    {
        await using var db = await factory.CreateDbContextAsync();
        foreach (var site in new[] { _hikka, _shikimori })
        {
            string key = CacheKey + "-" + site.Name;
            string? json = await db.Database.SqlQuery<string>($"SELECT Json AS Value FROM MediaCache WHERE Source = {CacheSource} AND ExternalId = {key}").SingleOrDefaultAsync();
            try
            {
                if (json is not null && JsonSerializer.Deserialize<Dictionary<int, Name>>(json, Json) is { } names)
                    site.Names = new(names);
            }
            catch (JsonException)
            {
                // Asked for again.
            }
        }
    }

    private async Task WriteAsync(Site site)
    {
        var now = clock.UtcNow;
        // Nobody has looked at the others for months.
        string json = JsonSerializer.Serialize(site.Names.Where(pair => now - pair.Value.At < Good * 6).ToDictionary(), Json), key = CacheKey + "-" + site.Name;
        long at = now.ToUnixTimeSeconds();
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO MediaCache (Source, ExternalId, Json, FetchedUtc) VALUES ({CacheSource}, {key}, {json}, {at})
            ON CONFLICT (Source, ExternalId) DO UPDATE SET Json = excluded.Json, FetchedUtc = excluded.FetchedUtc
            """);
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "{Site} didn't answer about anime titles ({FailureType})")]
    private static partial void LogFailed(ILogger logger, string site, string failureType);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Anime titles from {Site} weren't saved ({FailureType})")]
    private static partial void LogUnsaved(ILogger logger, string site, string failureType);
}
