using System.Globalization;
using System.Net;
using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Media;

/// <summary>
/// Dates in the MediaCache table, one row for each title. All anime are asked about together, fifty at a time; a series or
/// a film takes one question a day, and one that has ended a question every two weeks.
/// </summary>
internal sealed partial class ReleaseDates(IHttpClientFactory clients, IDbContextFactory<HappyMixDbContext> factory, IConfiguration configuration, IClock clock,
    ILogger<ReleaseDates> logger) : IReleaseDates
{
    /// <summary>The name in MediaCache. A new number when <see cref="Kept"/> changes its shape.</summary>
    private const string CacheSource = "release-dates-1";
    private const int AnimeAtOnce = 50, MostPages = 20, MostFailures = 3;
    private static readonly TimeSpan AnimeAge = TimeSpan.FromHours(2), Age = TimeSpan.FromHours(20), EndedAge = TimeSpan.FromDays(14),
        Remembered = TimeSpan.FromDays(100), AnimeBack = TimeSpan.FromDays(35), AnimeAhead = TimeSpan.FromDays(200);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>Between two questions: TVmaze allows 20 in ten seconds, AniList 30 a minute at its slowest.</summary>
    internal TimeSpan Pause { get; init; } = TimeSpan.FromMilliseconds(600);
    internal TimeSpan AnimePause { get; init; } = TimeSpan.FromSeconds(2);

    /// <param name="Ended">Nothing more is planned.</param>
    /// <param name="MalId">An anime's number on MyAnimeList.</param>
    internal sealed record Kept(bool Ended, MediaRelease[] Releases, int? MalId = null);

    private string? TmdbKey => configuration["Media:TmdbApiKey"] is { Length: > 0 } key ? key : null;

    public async Task<IReadOnlyDictionary<MediaRef, IReadOnlyList<MediaRelease>>> KnownAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken) =>
        (await ReadAsync(titles, cancellationToken)).ToDictionary(item => item.Key, item => (IReadOnlyList<MediaRelease>)item.Value.Kept.Releases);

    public async Task<IReadOnlyDictionary<MediaRef, int>> MalIdsAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken) =>
        (await ReadAsync(titles.Where(title => title.Source == "anilist").ToArray(), cancellationToken)).Where(item => item.Value.Kept.MalId is not null)
            .ToDictionary(item => item.Key, item => item.Value.Kept.MalId!.Value);

    public void Learn(MediaRef title) => _ = Task.Run(() => RenewAsync([title], CancellationToken.None));

    public async Task RenewAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken)
    {
        var known = await ReadAsync(titles, cancellationToken);
        var now = clock.UtcNow;
        var old = titles.Distinct().Where(title => !known.TryGetValue(title, out var row)
            || now - row.At >= (title.Source == "anilist" ? AnimeAge : row.Kept.Ended ? EndedAge : Age)).ToLookup(title => title.Source);
        await EachAsync(old["anilist"].Where(title => int.TryParse(title.ExternalId, NumberStyles.None, CultureInfo.InvariantCulture, out _)).Chunk(AnimeAtOnce), AnimePause,
            async part =>
            {
                foreach (var (title, kept) in await AskAnimeAsync(part, cancellationToken))
                    // The answer reaches back only a few weeks; the days before them stay as they were.
                    await WriteAsync(title, known.TryGetValue(title, out var before) ? kept with { Releases = [.. Before(before.Kept, now), .. kept.Releases] } : kept, cancellationToken);
            }, cancellationToken);
        await EachAsync(old["tvmaze"], Pause, title => AskOneAsync(title,
            $"https://api.tvmaze.com/shows/{Uri.EscapeDataString(title.ExternalId)}?embed[]=episodes&embed[]=seasons", show => ParseSeries(show, now - Remembered), cancellationToken), cancellationToken);
        if (TmdbKey is { } key)
            await EachAsync(old["tmdb"], Pause, title => AskOneAsync(title,
                $"https://api.themoviedb.org/3/movie/{Uri.EscapeDataString(title.ExternalId)}?api_key={key}", film => ParseFilm(film, now), cancellationToken), cancellationToken);
    }

    /// <summary>One question after another. A catalog that is busy, or fails again and again, is left alone until the next time.</summary>
    private async Task EachAsync<T>(IEnumerable<T> items, TimeSpan pause, Func<T, Task> ask, CancellationToken cancellationToken)
    {
        int failures = 0;
        bool first = true;
        foreach (var item in items)
        {
            if (!first)
                await Task.Delay(pause, cancellationToken);
            first = false;
            try
            {
                await ask(item);
                failures = 0;
            }
            catch (Exception error) when (!cancellationToken.IsCancellationRequested)
            {
                LogFailed(logger, error.GetType().Name);
                if (error is HttpRequestException { StatusCode: HttpStatusCode.TooManyRequests } || ++failures >= MostFailures)
                    return;
            }
        }
    }

    // ---------- Questions ----------

    private async Task AskOneAsync(MediaRef title, string url, Func<JsonElement, Kept> parse, CancellationToken cancellationToken)
    {
        using var client = clients.CreateClient(MediaCatalog.HttpClientName);
        using var response = await client.GetAsync(url, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            // The catalog has no such title any more.
            await WriteAsync(title, new Kept(true, []), cancellationToken);
            return;
        }
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        await WriteAsync(title, parse(document.RootElement), cancellationToken);
    }

    private async Task<IReadOnlyDictionary<MediaRef, Kept>> AskAnimeAsync(MediaRef[] titles, CancellationToken cancellationToken)
    {
        int[] ids = titles.Select(title => int.Parse(title.ExternalId, CultureInfo.InvariantCulture)).ToArray();
        var now = clock.UtcNow;
        var media = await PagesAsync("query ($page: Int, $ids: [Int]) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } media(id_in: $ids, type: ANIME) "
            + "{ id idMal format episodes startDate { year month day } } } }", page => new { page, ids }, cancellationToken);
        await Task.Delay(AnimePause, cancellationToken);
        var schedule = await PagesAsync("query ($page: Int, $ids: [Int], $from: Int, $to: Int) { Page(page: $page, perPage: 50) { pageInfo { hasNextPage } "
            + "airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) { mediaId episode airingAt } } }",
            page => new { page, ids, from = (now - AnimeBack).ToUnixTimeSeconds(), to = (now + AnimeAhead).ToUnixTimeSeconds() }, cancellationToken);
        return ParseAnime(titles, media, schedule, now - AnimeBack);
    }

    private async Task<IReadOnlyList<JsonElement>> PagesAsync(string query, Func<int, object> variables, CancellationToken cancellationToken)
    {
        var pages = new List<JsonElement>();
        using var client = clients.CreateClient(MediaCatalog.HttpClientName);
        for (int page = 1; page <= MostPages; page++)
        {
            if (page > 1)
                await Task.Delay(AnimePause, cancellationToken);
            using var document = await AniListApi.AskAsync(client, query, variables(page), cancellationToken);
            // Without a page it is an error in AniList's words, not a title without dates.
            if (!document.RootElement.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object || !data.TryGetProperty("Page", out var part)
                || part.ValueKind != JsonValueKind.Object)
                throw new JsonException("AniList answered without a page.");
            pages.Add(part.Clone());
            if (!part.TryGetProperty("pageInfo", out var info) || !info.TryGetProperty("hasNextPage", out var more) || more.ValueKind != JsonValueKind.True)
                break;
        }
        return pages;
    }

    // ---------- Answers ----------

    /// <summary>Episodes, and seasons whose first day is known before their episodes are.</summary>
    internal static Kept ParseSeries(JsonElement show, DateTimeOffset from)
    {
        var embedded = show.TryGetProperty("_embedded", out var found) ? found : default;
        var episodes = MediaCatalog.Items(embedded, "episodes")
            .Select(item => (Season: MediaCatalog.Int(item, "season"), Number: MediaCatalog.Int(item, "number"), When: When(item)))
            .Where(item => item is { Season: > 0, Number: > 0, When: not null })
            .Select(item => new MediaRelease(item.Season, item.Number, item.When!.Value.Day, item.When.Value.At)).ToArray();
        var seasons = MediaCatalog.Items(embedded, "seasons").Select(item => (Number: MediaCatalog.Int(item, "number"), Day: Day(MediaCatalog.Text(item, "premiereDate"))))
            .Where(item => item is { Number: > 0, Day: not null } && !episodes.Any(episode => episode.Season == item.Number && episode.Episode == 1))
            .Select(item => new MediaRelease(item.Number, null, item.Day, null));
        return new Kept(MediaCatalog.Text(show, "status") == "Ended", episodes.Concat(seasons).Where(item => !IsBefore(item, from)).ToArray());

        // Shows that come out all at once have a day and no time; TVmaze then says noon in "airstamp", which nobody promised.
        static (DateOnly? Day, DateTimeOffset? At)? When(JsonElement item) =>
            MediaCatalog.Text(item, "airtime") is not null && DateTimeOffset.TryParse(MediaCatalog.Text(item, "airstamp"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at)
                ? (null, at) : Day(MediaCatalog.Text(item, "airdate")) is { } day ? (day, null) : null;
    }

    internal static Kept ParseFilm(JsonElement film, DateTimeOffset now) => Day(MediaCatalog.Text(film, "release_date")) is { } day
        ? new Kept(day < DateOnly.FromDateTime(now.UtcDateTime), [new MediaRelease(null, null, day, null)]) : new Kept(false, []);

    /// <summary>Episodes with their times. The first day stands in for a first episode that has no time.</summary>
    internal static IReadOnlyDictionary<MediaRef, Kept> ParseAnime(IReadOnlyCollection<MediaRef> titles, IEnumerable<JsonElement> media, IEnumerable<JsonElement> schedule, DateTimeOffset from)
    {
        var details = media.SelectMany(page => MediaCatalog.Items(page, "media")).Where(item => MediaCatalog.Text(item, "id") is not null)
            .DistinctBy(item => MediaCatalog.Text(item, "id")).ToDictionary(item => MediaCatalog.Text(item, "id")!);
        var aired = schedule.SelectMany(page => MediaCatalog.Items(page, "airingSchedules"))
            .Select(item => (Id: MediaCatalog.Text(item, "mediaId"), Number: MediaCatalog.Int(item, "episode"), At: MediaCatalog.Int(item, "airingAt")))
            .Where(item => item is { Id: not null, Number: > 0, At: not null }).DistinctBy(item => (item.Id, item.Number)).ToLookup(item => item.Id!);
        return titles.ToDictionary(title => title, title =>
        {
            var about = details.GetValueOrDefault(title.ExternalId);
            // A film, or a special of one part, has no episodes to count.
            bool whole = MediaCatalog.Text(about, "format") == "MOVIE" || MediaCatalog.Int(about, "episodes") == 1;
            var releases = aired[title.ExternalId].Select(item => new MediaRelease(null, whole ? null : item.Number, null, DateTimeOffset.FromUnixTimeSeconds(item.At!.Value))).ToList();
            if (!aired[title.ExternalId].Any(item => item.Number == 1) && about.ValueKind == JsonValueKind.Object && about.TryGetProperty("startDate", out var starts)
                && (MediaCatalog.Int(starts, "year"), MediaCatalog.Int(starts, "month"), MediaCatalog.Int(starts, "day")) is ({ } year, { } month, { } day)
                && Day($"{year:0000}-{month:00}-{day:00}") is { } first)
                releases.Insert(0, new MediaRelease(null, null, first, null));
            return new Kept(false, releases.Where(item => !IsBefore(item, from)).ToArray(), MediaCatalog.Int(about, "idMal"));
        });
    }

    /// <summary>What is remembered of the time before the weeks that <see cref="AskAnimeAsync"/> asks about.</summary>
    private static IEnumerable<MediaRelease> Before(Kept kept, DateTimeOffset now) =>
        kept.Releases.Where(item => IsBefore(item, now - AnimeBack) && !IsBefore(item, now - Remembered));

    private static bool IsBefore(MediaRelease release, DateTimeOffset at) => release.At is { } time ? time < at : release.Day < DateOnly.FromDateTime(at.UtcDateTime);

    private static DateOnly? Day(string? text) => DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) ? day : null;

    // ---------- Keeping ----------

    private static string Key(MediaRef title) => $"{title.Source}:{title.ExternalId}";

    private async Task<Dictionary<MediaRef, (Kept Kept, DateTimeOffset At)>> ReadAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken)
    {
        var found = new Dictionary<MediaRef, (Kept, DateTimeOffset)>();
        if (titles.Count == 0)
            return found;
        var wanted = titles.Distinct().ToDictionary(Key);
        string keys = JsonSerializer.Serialize(wanted.Keys);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        foreach (var row in await db.Database.SqlQuery<Row>(
                     $"SELECT ExternalId, Json, FetchedUtc FROM MediaCache WHERE Source = {CacheSource} AND ExternalId IN (SELECT value FROM json_each({keys}))").ToListAsync(cancellationToken))
            if (Read(row.Json) is { } kept)
                found[wanted[row.ExternalId]] = (kept, DateTimeOffset.FromUnixTimeSeconds(row.FetchedUtc));
        return found;

        static Kept? Read(string json)
        {
            try
            {
                return JsonSerializer.Deserialize<Kept>(json, Json);
            }
            catch (JsonException)
            {
                return null;
            }
        }
    }

    private async Task WriteAsync(MediaRef title, Kept kept, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string json = JsonSerializer.Serialize(kept, Json);
        long now = clock.UtcNow.ToUnixTimeSeconds();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO MediaCache (Source, ExternalId, Json, FetchedUtc) VALUES ({CacheSource}, {Key(title)}, {json}, {now})
            ON CONFLICT (Source, ExternalId) DO UPDATE SET Json = excluded.Json, FetchedUtc = excluded.FetchedUtc
            """, cancellationToken);
    }

    private sealed record Row(string ExternalId, string Json, long FetchedUtc);

    // The address of a film's question holds the key, so only the kind of failure is written.
    [LoggerMessage(Level = LogLevel.Warning, Message = "Release dates weren't renewed ({FailureType})")]
    private static partial void LogFailed(ILogger logger, string failureType);
}
