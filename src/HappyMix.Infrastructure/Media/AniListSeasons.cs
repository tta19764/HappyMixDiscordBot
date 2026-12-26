using System.Collections.Concurrent;
using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Media;

/// <summary>
/// Seasons from AniList. An answer is good for hours and stays in the MediaCache table, so a restart doesn't lose it. Once
/// it is old, whoever comes next still gets it at once while AniList is asked again; only a very old one is waited for a little.
/// </summary>
internal sealed partial class AniListSeasons(IHttpClientFactory clients, IDbContextFactory<HappyMixDbContext> factory, IClock clock, ILogger<AniListSeasons> logger) : IAnimeSeasons
{
    /// <summary>The name in MediaCache. A new number when <see cref="AnimeList"/> changes its shape.</summary>
    private const string CacheSource = "anilist-seasons-2";
    private const string Fields = "id idMal countryOfOrigin isAdult title { english romaji } format status episodes duration startDate { year month day } nextAiringEpisode { episode airingAt } "
        + "coverImage { large } genres averageScore popularity siteUrl";

    /// <summary>Titles few people follow are left out of the older ones that still air, unless they have an episode these days.</summary>
    private const int LeastPopular = 1000;

    private static readonly TimeSpan Retry = TimeSpan.FromMinutes(2), Patience = TimeSpan.FromMinutes(3), LongestPause = TimeSpan.FromSeconds(70),
        Back = TimeSpan.FromDays(1), Ahead = TimeSpan.FromDays(9);

    /// <summary>When an answer is asked for anew, when it is too old to show without waiting, and how long to wait then.</summary>
    /// <param name="FirstWait">The wait while there is no answer at all.</param>
    private sealed record Rule(TimeSpan Old, TimeSpan VeryOld, TimeSpan FirstWait, TimeSpan Wait);

    private static readonly Rule Season = new(TimeSpan.FromHours(6), TimeSpan.FromDays(1), TimeSpan.FromSeconds(25), TimeSpan.FromSeconds(8)),
        Airing = Season with { Old = TimeSpan.FromHours(2) },
        // The daily job asks; whoever opens the page does only when that failed.
        Announced = Season with { Old = TimeSpan.FromHours(50), VeryOld = TimeSpan.FromDays(4) },
        Renewed = new(TimeSpan.FromHours(1), TimeSpan.FromHours(1), Patience + TimeSpan.FromSeconds(10), Patience + TimeSpan.FromSeconds(10));
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>One question, its last answer and whether it is being asked now.</summary>
    private sealed class Shelf
    {
        public Task<AnimeSnapshot>? Kept;
        public AnimeSnapshot Answer = new(null, null, false);
        public Task Asking = Task.CompletedTask;
        public DateTimeOffset NotBefore;
        public bool Read;
    }

    private readonly ConcurrentDictionary<string, Shelf> _shelves = new();

    public Task<AnimeSnapshot> SeasonAsync(AnimeSeason season, CancellationToken cancellationToken) =>
        GetAsync($"{season.Year}-{season.Name}", Season, patience => AskSeasonAsync(season, patience), cancellationToken);

    public Task<AnimeSnapshot> AiringAsync(CancellationToken cancellationToken) => GetAsync("airing", Airing, AskAiringAsync, cancellationToken);

    public Task<AnimeSnapshot> AnnouncedAsync(CancellationToken cancellationToken) => GetAsync("announced", Announced, AskAnnouncedAsync, cancellationToken);

    public Task<AnimeSnapshot> RenewAnnouncedAsync(CancellationToken cancellationToken) => GetAsync("announced", Renewed, AskAnnouncedAsync, cancellationToken);

    public AnimeTitle? Find(string id) =>
        _shelves.Values.Select(shelf => shelf.Answer.List?.Titles.FirstOrDefault(title => title.Id == id)).FirstOrDefault(title => title is not null);

    private async Task<AnimeSnapshot> GetAsync(string key, Rule rule, Func<CancellationToken, Task<AnimeList>> ask, CancellationToken cancellationToken)
    {
        var shelf = _shelves.GetOrAdd(key, _ => new Shelf());
        Task<AnimeSnapshot> kept;
        lock (shelf)
            kept = shelf.Kept is null or { IsFaulted: true } ? shelf.Kept = ReadAsync(key) : shelf.Kept;
        var saved = await kept.WaitAsync(cancellationToken);
        Task asking;
        TimeSpan old;
        lock (shelf)
        {
            if (!shelf.Read)
                (shelf.Read, shelf.Answer) = (true, saved);
            var now = clock.UtcNow;
            old = shelf.Answer.AskedAt is { } at ? now - at : TimeSpan.MaxValue;
            if ((old >= rule.Old || shelf.Answer.Failed) && now >= shelf.NotBefore && shelf.Asking.IsCompleted)
                shelf.Asking = Task.Run(() => AskAsync(shelf, key, ask), CancellationToken.None);
            asking = shelf.Asking;
        }
        if (old >= rule.VeryOld && !asking.IsCompleted)
        {
            try
            {
                await asking.WaitAsync(old == TimeSpan.MaxValue ? rule.FirstWait : rule.Wait, cancellationToken);
            }
            catch (TimeoutException)
            {
                // It goes on, and the next one who opens the page finds the answer.
                return shelf.Answer with { Failed = true };
            }
        }
        return shelf.Answer;
    }

    private async Task AskAsync(Shelf shelf, string key, Func<CancellationToken, Task<AnimeList>> ask)
    {
        using var patience = new CancellationTokenSource(Patience);
        try
        {
            var list = await ask(patience.Token);
            var at = clock.UtcNow;
            // Kept first: an answer that can't be saved counts as none, and is asked for again.
            await WriteAsync(key, list, at);
            lock (shelf)
                shelf.Answer = new AnimeSnapshot(list, at, false);
        }
        catch (Exception error)
        {
            LogFailed(logger, key, error.GetType().Name);
            lock (shelf)
            {
                shelf.NotBefore = clock.UtcNow + (error is AniListBusyException { Wait: var wait } && wait > Retry ? wait : Retry);
                shelf.Answer = shelf.Answer with { Failed = true };
            }
        }
    }

    // ---------- Questions ----------

    private async Task<AnimeList> AskSeasonAsync(AnimeSeason season, CancellationToken cancellationToken) => new(ParseTitles(await PagesAsync(
        "query ($page: Int, $season: MediaSeason, $year: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } media(season: $season, seasonYear: $year, type: ANIME, isAdult: false, "
            + "status_not: CANCELLED, format_not: MUSIC, sort: POPULARITY_DESC) { " + Fields + " } } }",
        page => new { page, season = season.Name == SeasonName.Autumn ? "FALL" : season.Name.ToString().ToUpperInvariant(), year = season.Year }, 6, cancellationToken)), []);

    private async Task<AnimeList> AskAnnouncedAsync(CancellationToken cancellationToken) => new(ParseTitles(await PagesAsync(
        "query ($page: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } media(status: NOT_YET_RELEASED, type: ANIME, isAdult: false, format_not: MUSIC, sort: POPULARITY_DESC) { "
            + Fields + " } } }",
        page => new { page }, 30, cancellationToken)), []);

    private async Task<AnimeList> AskAiringAsync(CancellationToken cancellationToken)
    {
        var titles = ParseTitles(await PagesAsync(
            "query ($page: Int, $least: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } media(status: RELEASING, type: ANIME, isAdult: false, format_not: MUSIC, "
                + "popularity_greater: $least, sort: POPULARITY_DESC) { " + Fields + " } } }",
            page => new { page, least = LeastPopular }, 4, cancellationToken));
        var now = clock.UtcNow;
        var (scheduled, episodes) = ParseSchedule(await PagesAsync(
            "query ($page: Int, $from: Int, $to: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) "
                + "{ episode airingAt media { " + Fields + " } } } }",
            page => new { page, from = (now - Back).ToUnixTimeSeconds(), to = (now + Ahead).ToUnixTimeSeconds() }, 10, cancellationToken));
        // Without a next episode these are mostly teasers and channels that never end.
        return new([.. scheduled.Concat(titles.Where(title => title.Next is not null)).DistinctBy(title => title.Id)], episodes);
    }

    /// <summary>The pages one after another; when AniList asks to wait, it is asked that page once more.</summary>
    private async Task<IReadOnlyList<JsonElement>> PagesAsync(string query, Func<int, object> variables, int most, CancellationToken cancellationToken)
    {
        var pages = new List<JsonElement>();
        using var client = clients.CreateClient(MediaCatalog.HttpClientName);
        bool more = true;
        for (int page = 1; more && page <= most; page++)
        {
            JsonDocument document;
            try
            {
                document = await AniListApi.AskAsync(client, query, variables(page), cancellationToken);
            }
            catch (AniListBusyException busy) when (busy.Wait <= LongestPause)
            {
                await Task.Delay(busy.Wait, cancellationToken);
                document = await AniListApi.AskAsync(client, query, variables(page), cancellationToken);
            }
            using (document)
            {
                // Without a page it is an error in AniList's words, not an empty season.
                var part = Object(Object(document.RootElement, "data"), "Page") ?? throw new JsonException("AniList answered without a page.");
                pages.Add(part.Clone());
                more = Object(part, "pageInfo") is { } info && info.TryGetProperty("hasNextPage", out var next) && next.ValueKind == JsonValueKind.True;
            }
        }
        return pages;
    }

    // ---------- Answers ----------

    internal static AnimeTitle[] ParseTitles(IEnumerable<JsonElement> pages) =>
        pages.SelectMany(page => Items(page, "media")).Select(item => Title(item)).OfType<AnimeTitle>().DistinctBy(title => title.Id).ToArray();

    internal static (AnimeTitle[] Titles, AnimeEpisode[] Episodes) ParseSchedule(IEnumerable<JsonElement> pages)
    {
        var aired = pages.SelectMany(page => Items(page, "airingSchedules"))
            .Select(item => (Title: Title(Object(item, "media")), Number: Int(item, "episode"), At: Int(item, "airingAt")))
            .Where(item => item is { Title: not null, Number: > 0, At: not null }).ToArray();
        return (aired.Select(item => item.Title!).DistinctBy(title => title.Id).ToArray(),
            aired.Select(item => new AnimeEpisode(item.Title!.Id, item.Number!.Value, DateTimeOffset.FromUnixTimeSeconds(item.At!.Value))).Distinct().ToArray());
    }

    /// <summary>One title; null for adult ones, music videos and what has no name.</summary>
    private static AnimeTitle? Title(JsonElement? found)
    {
        if (found is not { } anime || Int(anime, "id") is not { } id || anime.TryGetProperty("isAdult", out var adult) && adult.ValueKind == JsonValueKind.True
            || Text(anime, "format") == "MUSIC" || Text(anime, "status") == "CANCELLED")
            return null;
        var names = Object(anime, "title");
        string? english = Text(names, "english"), romaji = Text(names, "romaji");
        if ((english ?? romaji) is not { } name)
            return null;
        var (starts, next) = (Object(anime, "startDate"), Object(anime, "nextAiringEpisode"));
        int? month = Int(starts, "month");
        return new AnimeTitle(id.ToString(System.Globalization.CultureInfo.InvariantCulture), name, romaji != name ? romaji : null, Text(anime, "siteUrl"), Text(Object(anime, "coverImage"), "large"),
            Text(anime, "format") switch { "TV" or "ONA" => AnimeFormat.Series, "TV_SHORT" => AnimeFormat.ShortSeries, "MOVIE" => AnimeFormat.Film, _ => AnimeFormat.Special },
            Text(anime, "status") switch { "FINISHED" => AnimeState.Finished, "RELEASING" => AnimeState.Airing, "HIATUS" => AnimeState.Paused, _ => AnimeState.Coming },
            Int(anime, "episodes") is > 0 and var episodes ? episodes : null, Int(anime, "duration") is > 0 and var minutes ? minutes : null,
            Int(starts, "year") is { } year ? new AnimeDay(year, month, month is null ? null : Int(starts, "day")) : null,
            Int(next, "episode"), Int(next, "airingAt") is { } at ? DateTimeOffset.FromUnixTimeSeconds(at) : null,
            Items(anime, "genres").Select(item => item.ValueKind == JsonValueKind.String ? item.GetString() : null).OfType<string>().Take(4).ToArray(),
            Int(anime, "averageScore") / 10.0, Int(anime, "popularity") ?? 0, Int(anime, "idMal"), Text(anime, "countryOfOrigin"));
    }

    private static JsonElement? Object(JsonElement? element, string name) =>
        element is { ValueKind: JsonValueKind.Object } parent && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Object ? value : null;

    private static JsonElement[] Items(JsonElement element, string name) =>
        element.TryGetProperty(name, out var array) && array.ValueKind == JsonValueKind.Array ? [.. array.EnumerateArray()] : [];

    private static string? Text(JsonElement? element, string name) =>
        element is { ValueKind: JsonValueKind.Object } parent && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            && value.GetString() is { Length: > 0 } text ? text : null;

    private static int? Int(JsonElement? element, string name) =>
        element is { ValueKind: JsonValueKind.Object } parent && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number
            && value.TryGetInt32(out int number) ? number : null;

    // ---------- Keeping ----------

    private async Task<AnimeSnapshot> ReadAsync(string key)
    {
        await using var db = await factory.CreateDbContextAsync();
        var row = await db.Database.SqlQuery<Row>($"SELECT Json, FetchedUtc FROM MediaCache WHERE Source = {CacheSource} AND ExternalId = {key}").SingleOrDefaultAsync();
        try
        {
            return row is not null && JsonSerializer.Deserialize<AnimeList>(row.Json, Json) is { } list
                ? new AnimeSnapshot(list, DateTimeOffset.FromUnixTimeSeconds(row.FetchedUtc), false) : new AnimeSnapshot(null, null, false);
        }
        catch (JsonException)
        {
            return new AnimeSnapshot(null, null, false);
        }
    }

    private async Task WriteAsync(string key, AnimeList list, DateTimeOffset asked)
    {
        await using var db = await factory.CreateDbContextAsync();
        string json = JsonSerializer.Serialize(list, Json);
        long at = asked.ToUnixTimeSeconds();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO MediaCache (Source, ExternalId, Json, FetchedUtc) VALUES ({CacheSource}, {key}, {json}, {at})
            ON CONFLICT (Source, ExternalId) DO UPDATE SET Json = excluded.Json, FetchedUtc = excluded.FetchedUtc
            """);
    }

    private sealed record Row(string Json, long FetchedUtc);

    [LoggerMessage(Level = LogLevel.Warning, Message = "AniList didn't answer about {Season} ({FailureType})")]
    private static partial void LogFailed(ILogger logger, string season, string failureType);
}
