using System.Globalization;
using System.Net;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Infrastructure.Media;
using HappyMix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace HappyMix.Application.Tests.Calendar;

/// <summary>Dates from the catalogs are kept, asked for rarely, and stay when a catalog doesn't answer.</summary>
public sealed class ReleaseDatesTests : IDisposable
{
    private static readonly MediaRef Show = new("tvmaze", "1"), Weekly = new("anilist", "2"), AnimeFilm = new("anilist", "3"), Vague = new("anilist", "4"), Film = new("tmdb", "5");
    private SqliteTestDatabase? _database;
    private readonly Clock _clock = new();
    private readonly Web _web = new();

    public void Dispose()
    {
        _web.Dispose();
        _database?.Dispose();
    }

    private async Task<ReleaseDates> CreateAsync(string? key = null)
    {
        _database ??= await SqliteTestDatabase.CreateAsync();
        var settings = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Media:TmdbApiKey"] = key }).Build();
        return new(_web, _database.Services.GetRequiredService<IDbContextFactory<HappyMixDbContext>>(), settings, _clock, NullLogger<ReleaseDates>.Instance)
        {
            Pause = TimeSpan.Zero, AnimePause = TimeSpan.Zero
        };
    }

    private static async Task<IReadOnlyList<MediaRelease>> OneAsync(ReleaseDates dates, MediaRef title) => (await dates.KnownAsync([title], CancellationToken.None))[title];

    [Fact]
    public async Task ASeriesHasTimesOnlyWhereTheyAreKnown()
    {
        var dates = await CreateAsync();
        Assert.Empty(await dates.KnownAsync([Show], CancellationToken.None));
        Assert.Empty(_web.Asked);
        await dates.RenewAsync([Show], CancellationToken.None);
        Assert.Equal(
        [
            // Noon in "airstamp" isn't a time when "airtime" is empty.
            new(2, 1, null, At("2026-12-20T02:00:00Z")), new(2, 2, new DateOnly(2026, 12, 27), null),
            // The third season has a first day and no episodes yet; the fourth has nothing.
            new(3, null, new DateOnly(2027, 3, 1), null)
        ], await OneAsync(dates, Show));
    }

    [Fact]
    public async Task AllAnimeAreAskedAboutTogether()
    {
        var dates = await CreateAsync();
        await dates.RenewAsync([Weekly, AnimeFilm, Vague], CancellationToken.None);
        Assert.Equal(2, _web.Asked.Count);
        Assert.Equal([new(null, 1, null, At("2026-12-21T15:00:00Z")), new(null, 2, null, At("2026-12-28T15:00:00Z"))], await OneAsync(dates, Weekly));
        Assert.Equal([new(null, null, new DateOnly(2027, 3, 26), null)], await OneAsync(dates, AnimeFilm));
        // Only a month is announced.
        Assert.Empty(await OneAsync(dates, Vague));
        // The number by which other sites know it, where it has one.
        Assert.Equal([(Weekly, 22)], (await dates.MalIdsAsync([Show, Weekly, AnimeFilm], CancellationToken.None)).Select(item => (item.Key, item.Value)));
    }

    [Fact]
    public async Task EpisodesThatTheAnswerNoLongerReachesStay()
    {
        var dates = await CreateAsync();
        await dates.RenewAsync([Weekly], CancellationToken.None);
        _clock.UtcNow += TimeSpan.FromDays(36);
        _web.Episodes = """{"mediaId":2,"episode":7,"airingAt":1801839600}""";
        await dates.RenewAsync([Weekly], CancellationToken.None);
        Assert.Equal([1, 7], (await OneAsync(dates, Weekly)).Select(item => item.Episode));
    }

    [Fact]
    public async Task FilmsNeedAKey()
    {
        await (await CreateAsync()).RenewAsync([Film], CancellationToken.None);
        Assert.Empty(_web.Asked);
        var dates = await CreateAsync("key");
        await dates.RenewAsync([Film], CancellationToken.None);
        Assert.Equal([new(null, null, new DateOnly(2027, 2, 12), null)], await OneAsync(dates, Film));
    }

    [Fact]
    public async Task ASeriesIsAskedAboutOnceADayAndKeepsItsDatesWhenTheCatalogFails()
    {
        await (await CreateAsync()).RenewAsync([Show, Show], CancellationToken.None);
        // A restart changes nothing.
        var dates = await CreateAsync();
        _clock.UtcNow += TimeSpan.FromHours(3);
        await dates.RenewAsync([Show], CancellationToken.None);
        Assert.Single(_web.Asked);
        _clock.UtcNow += TimeSpan.FromHours(20);
        _web.Broken = HttpStatusCode.BadGateway;
        await dates.RenewAsync([Show], CancellationToken.None);
        Assert.Equal(3, (await OneAsync(dates, Show)).Count);
        _web.Broken = null;
        await dates.RenewAsync([Show], CancellationToken.None);
        Assert.Equal(3, _web.Asked.Count);
        // A title the catalog removed has no dates.
        _clock.UtcNow += TimeSpan.FromDays(1);
        _web.Broken = HttpStatusCode.NotFound;
        await dates.RenewAsync([Show], CancellationToken.None);
        Assert.Empty(await OneAsync(dates, Show));
    }

    [Fact]
    public async Task ABusyCatalogIsLeftAloneUntilTheNextTime()
    {
        _web.Broken = HttpStatusCode.TooManyRequests;
        await (await CreateAsync()).RenewAsync([Show, new("tvmaze", "8"), new("tvmaze", "9")], CancellationToken.None);
        Assert.Single(_web.Asked);
    }

    private static DateTimeOffset At(string at) => DateTimeOffset.Parse(at, CultureInfo.InvariantCulture);

    private sealed class Clock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 26, 12, 0, 0, TimeSpan.Zero);
    }

    private sealed class Web : HttpMessageHandler, IHttpClientFactory
    {
        public List<string> Asked { get; } = [];
        public HttpStatusCode? Broken { get; set; }
        public string Episodes { get; set; } = """{"mediaId":2,"episode":1,"airingAt":1797865200},{"mediaId":2,"episode":2,"airingAt":1798470000}""";
        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            string question = request.Content is { } content ? await content.ReadAsStringAsync(cancellationToken) : "";
            Asked.Add(request.RequestUri + question);
            if (Broken is { } status)
                return new HttpResponseMessage(status);
            string answer = request.RequestUri!.Host switch
            {
                "api.tvmaze.com" => """
                    {"id":1,"status":"Running","_embedded":{"episodes":[
                      {"season":1,"number":1,"airdate":"2024-01-01","airtime":"21:00","airstamp":"2024-01-02T02:00:00+00:00"},
                      {"season":2,"number":1,"airdate":"2026-12-19","airtime":"21:00","airstamp":"2026-12-20T02:00:00+00:00"},
                      {"season":2,"number":2,"airdate":"2026-12-27","airtime":"","airstamp":"2026-12-27T12:00:00+00:00"},
                      {"season":2,"number":3,"airdate":"","airtime":"","airstamp":null},
                      {"season":2,"number":null,"airdate":"2026-12-28","airtime":"21:00","airstamp":"2026-12-29T02:00:00+00:00"}],
                     "seasons":[{"number":2,"premiereDate":"2026-12-19"},{"number":3,"premiereDate":"2027-03-01"},{"number":4,"premiereDate":null}]}}
                    """,
                "api.themoviedb.org" => """{"id":5,"title":"Film","status":"Post Production","release_date":"2027-02-12"}""",
                _ when question.Contains("airingSchedules", StringComparison.Ordinal) => """{"data":{"Page":{"pageInfo":{"hasNextPage":false},"airingSchedules":[""" + Episodes + "]}}}",
                _ => """
                    {"data":{"Page":{"pageInfo":{"hasNextPage":false},"media":[
                      {"id":2,"idMal":22,"format":"TV","episodes":12,"startDate":{"year":2026,"month":12,"day":22}},
                      {"id":3,"format":"MOVIE","episodes":1,"startDate":{"year":2027,"month":3,"day":26}},
                      {"id":4,"format":"TV","episodes":null,"startDate":{"year":2027,"month":4,"day":null}}]}}}
                    """
            };
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(answer) };
        }
    }
}
