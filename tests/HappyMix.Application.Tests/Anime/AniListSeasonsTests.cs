using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Infrastructure.Media;
using HappyMix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace HappyMix.Application.Tests.Anime;

/// <summary>AniList is asked a few times a day, however many people look, and what it said stays when it doesn't answer.</summary>
public sealed class AniListSeasonsTests : IDisposable
{
    private static readonly AnimeSeason Winter = new(SeasonName.Winter, 2027);
    private SqliteTestDatabase? _database;
    private readonly Clock _clock = new();
    private readonly Web _web = new();

    public void Dispose()
    {
        _web.Dispose();
        _database?.Dispose();
    }

    private async Task<AniListSeasons> CreateAsync()
    {
        _database ??= await SqliteTestDatabase.CreateAsync();
        return new(_web, _database.Services.GetRequiredService<IDbContextFactory<HappyMixDbContext>>(), _clock, NullLogger<AniListSeasons>.Instance);
    }

    [Fact]
    public async Task ReadsEveryPageAndLeavesOutAdultTitles()
    {
        var list = (await (await CreateAsync()).SeasonAsync(Winter, CancellationToken.None)).List!;
        Assert.Equal(["1", "4"], list.Titles.Select(title => title.Id));
        var (first, second) = (list.Titles[0], list.Titles[1]);
        Assert.Equal(("Named", "Namae", 12, 8.4), (first.Title, first.OtherTitle, first.Episodes, first.Rating));
        Assert.Equal(new AnimeDay(2027, 1, 10), first.Starts);
        Assert.Equal((1, DateTimeOffset.FromUnixTimeSeconds(1799506800)), (first.Next, first.NextAt!.Value));
        // Only a month, no length, no English title: nothing is invented.
        Assert.Equal(("Only romaji", null, null, new AnimeDay(2027, 2, null)), (second.Title, second.OtherTitle, second.Episodes, second.Starts!));
        Assert.Equal(AnimeFormat.Special, second.Format);
        Assert.Contains("WINTER", _web.Questions[0], StringComparison.Ordinal);
        Assert.Equal(2, _web.Questions.Count);
    }

    [Fact]
    public async Task ManyReadersAndARestartAskOnce()
    {
        var seasons = await CreateAsync();
        await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => seasons.SeasonAsync(Winter, CancellationToken.None)));
        _clock.UtcNow += TimeSpan.FromHours(5);
        Assert.NotNull((await seasons.SeasonAsync(Winter, CancellationToken.None)).List);
        var restarted = await (await CreateAsync()).SeasonAsync(Winter, CancellationToken.None);
        Assert.Equal(2, restarted.List!.Titles.Count);
        Assert.Equal(2, _web.Questions.Count);
    }

    [Fact]
    public async Task OlderTitlesStayWhileAniListDoesntAnswer()
    {
        var seasons = await CreateAsync();
        var asked = (await seasons.SeasonAsync(Winter, CancellationToken.None)).AskedAt;
        _web.Broken = HttpStatusCode.BadGateway;
        _clock.UtcNow += TimeSpan.FromDays(2);
        var answer = await seasons.SeasonAsync(Winter, CancellationToken.None);
        Assert.Equal((true, asked, 2), (answer.Failed, answer.AskedAt, answer.List!.Titles.Count));
        // It isn't asked again right away.
        int questions = _web.Questions.Count;
        await seasons.SeasonAsync(Winter, CancellationToken.None);
        Assert.Equal(questions, _web.Questions.Count);
        _web.Broken = null;
        _clock.UtcNow += TimeSpan.FromMinutes(3);
        Assert.False((await seasons.SeasonAsync(Winter, CancellationToken.None)).Failed);
    }

    [Fact]
    public async Task WithoutAnyAnswerItSaysSo()
    {
        _web.Broken = HttpStatusCode.InternalServerError;
        var answer = await (await CreateAsync()).SeasonAsync(Winter, CancellationToken.None);
        Assert.Equal((null, null, true), (answer.List, answer.AskedAt, answer.Failed));
    }

    [Fact]
    public async Task WaitsWhenAniListIsBusy()
    {
        _web.BusyOnce = true;
        Assert.Equal(2, (await (await CreateAsync()).SeasonAsync(Winter, CancellationToken.None)).List!.Titles.Count);
        Assert.Equal(3, _web.Questions.Count);
    }

    [Fact]
    public async Task WhatAirsNowIsTheScheduleAndWhatHasANextEpisode()
    {
        var list = (await (await CreateAsync()).AiringAsync(CancellationToken.None)).List!;
        Assert.Equal([new AnimeEpisode("4", 3, DateTimeOffset.FromUnixTimeSeconds(1799000000))], list.Episodes);
        Assert.Equal(["4", "1"], list.Titles.Select(title => title.Id));
    }

    [Fact]
    public async Task TheDailyJobAsksForTheAnnouncedOnesSoReadersDont()
    {
        var seasons = await CreateAsync();
        Assert.Equal(["1", "4"], (await seasons.RenewAnnouncedAsync(CancellationToken.None)).List!.Titles.Select(title => title.Id));
        Assert.All(_web.Questions, question => Assert.Contains("NOT_YET_RELEASED", question, StringComparison.Ordinal));
        // A restart runs the job again, but the answer is minutes old.
        await seasons.RenewAnnouncedAsync(CancellationToken.None);
        _clock.UtcNow += TimeSpan.FromHours(30);
        Assert.False((await seasons.AnnouncedAsync(CancellationToken.None)).Failed);
        Assert.Equal(2, _web.Questions.Count);
        Assert.Equal(_clock.UtcNow, (await seasons.RenewAnnouncedAsync(CancellationToken.None)).AskedAt);
        Assert.Equal(4, _web.Questions.Count);
        Assert.Equal("1", seasons.Find("1")!.Id);
    }

    [Fact]
    public async Task WhenTheDailyJobGetsNoAnswerReadersAskAgain()
    {
        var seasons = await CreateAsync();
        await seasons.RenewAnnouncedAsync(CancellationToken.None);
        _web.Broken = HttpStatusCode.BadGateway;
        _clock.UtcNow += TimeSpan.FromDays(1);
        var answer = await seasons.RenewAnnouncedAsync(CancellationToken.None);
        Assert.Equal((true, 2), (answer.Failed, answer.List!.Titles.Count));
        _web.Broken = null;
        _clock.UtcNow += TimeSpan.FromMinutes(3);
        // The older titles come at once, and the new ones a moment later.
        Assert.NotNull((await seasons.AnnouncedAsync(CancellationToken.None)).List);
        for (int turn = 0; turn < 200 && (await seasons.AnnouncedAsync(CancellationToken.None)).Failed; turn++)
            await Task.Delay(20);
        Assert.Equal((false, _clock.UtcNow), ((await seasons.AnnouncedAsync(CancellationToken.None)) is var last ? (last.Failed, last.AskedAt!.Value) : default));
    }

    private sealed class Clock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 26, 12, 0, 0, TimeSpan.Zero);
    }

    private sealed class Web : HttpMessageHandler, IHttpClientFactory
    {
        private const string First = """
            {"id":1,"isAdult":false,"title":{"english":"Named","romaji":"Namae"},"format":"TV","status":"NOT_YET_RELEASED","episodes":12,"duration":24,"startDate":{"year":2027,"month":1,"day":10},
             "nextAiringEpisode":{"episode":1,"airingAt":1799506800},"coverImage":{"large":"https://example.com/1.jpg"},"genres":["Action"],"averageScore":84,"popularity":10,"siteUrl":"https://example.com/1"}
            """;
        private const string Adult = """{"id":2,"isAdult":true,"title":{"english":"Adult","romaji":null},"format":"OVA","status":"RELEASING"}""";
        private const string Nameless = """{"id":3,"isAdult":false,"title":{"english":null,"romaji":null},"format":"TV","status":"RELEASING"}""";
        private const string Second = """
            {"id":4,"isAdult":false,"title":{"english":null,"romaji":"Only romaji"},"format":null,"status":"NOT_YET_RELEASED","episodes":null,"duration":null,"startDate":{"year":2027,"month":2,"day":null},
             "nextAiringEpisode":null,"coverImage":null,"genres":[],"averageScore":null,"popularity":5,"siteUrl":null}
            """;

        public List<string> Questions { get; } = [];
        public HttpStatusCode? Broken { get; set; }
        public bool BusyOnce { get; set; }
        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            string question = await request.Content!.ReadAsStringAsync(cancellationToken);
            Questions.Add(question);
            if (Broken is { } status)
                return new HttpResponseMessage(status);
            if (BusyOnce)
            {
                BusyOnce = false;
                return new HttpResponseMessage(HttpStatusCode.TooManyRequests) { Headers = { RetryAfter = new RetryConditionHeaderValue(TimeSpan.Zero) } };
            }
            using var json = JsonDocument.Parse(question);
            bool first = json.RootElement.GetProperty("variables").GetProperty("page").GetInt32() == 1;
            string items = question.Contains("airingSchedules", StringComparison.Ordinal)
                ? $$""" "airingSchedules":[{"episode":3,"airingAt":1799000000,"media":{{Second}}},{"episode":1,"airingAt":1799000000,"media":{{Adult}}}] """
                : first ? $""" "media":[{First},{Adult},{Nameless}] """ : $""" "media":[{Second},{First}] """;
            bool more = first && !question.Contains("airingSchedules", StringComparison.Ordinal);
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("{\"data\":{\"Page\":{\"pageInfo\":{\"hasNextPage\":" + (more ? "true" : "false") + "}," + items + "}}}")
            };
        }
    }
}
