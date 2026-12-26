using System.Net;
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

/// <summary>Ukrainian and Russian titles are asked for in bundles, kept, and never stop the page.</summary>
public sealed class AnimeNameBookTests : IDisposable
{
    private SqliteTestDatabase? _database;
    private readonly Clock _clock = new();
    private readonly Web _web = new();
    private readonly List<AnimeNameBook> _books = [];

    public void Dispose()
    {
        _books.ForEach(book => book.Dispose());
        _web.Dispose();
        _database?.Dispose();
    }

    private async Task<AnimeNameBook> CreateAsync(int waitSeconds = 30)
    {
        _database ??= await SqliteTestDatabase.CreateAsync();
        var book = new AnimeNameBook(_web, _database.Services.GetRequiredService<IDbContextFactory<HappyMixDbContext>>(), _clock, NullLogger<AnimeNameBook>.Instance)
        {
            Pause = TimeSpan.Zero, Wait = TimeSpan.FromSeconds(waitSeconds)
        };
        _books.Add(book);
        return book;
    }

    [Fact]
    public async Task BothLanguagesComeAndWhatNobodyTranslatedIsLeftOut()
    {
        var names = await (await CreateAsync()).GetAsync([1, 2, 3, 3], CancellationToken.None);
        Assert.Equal(new AnimeNames("Українська 1", "Русское 1"), names[1]);
        // Hikka doesn't know the second one; nobody knows the third.
        Assert.Equal(new AnimeNames(null, "Русское 2"), names[2]);
        Assert.False(names.ContainsKey(3));
        Assert.Equal(["api.hikka.io", "shikimori.io"], _web.Hosts.Order());
    }

    [Fact]
    public async Task KnownNamesAreKeptAndMissingOnesAreAskedForTheNextDay()
    {
        await (await CreateAsync()).GetAsync([1, 2], CancellationToken.None);
        // After a restart too.
        var book = await CreateAsync();
        Assert.Equal("Українська 1", (await book.GetAsync([1, 2], CancellationToken.None))[1].Ukrainian);
        Assert.Equal(2, _web.Hosts.Count);
        _clock.UtcNow += TimeSpan.FromHours(25);
        _web.KnowsSecond = true;
        await book.GetAsync([1, 2], CancellationToken.None);
        for (int turn = 0; turn < 200 && (await book.GetAsync([2], CancellationToken.None))[2].Ukrainian is null; turn++)
            await Task.Delay(20);
        Assert.Equal("Українська 2", (await book.GetAsync([2], CancellationToken.None))[2].Ukrainian);
        Assert.Equal(["api.hikka.io", "api.hikka.io", "shikimori.io"], _web.Hosts.Order());
    }

    [Fact]
    public async Task ShikimoriTakesFiftyAtOnceAndLongNamesAreCut()
    {
        var names = await (await CreateAsync()).GetAsync([.. Enumerable.Range(1000, 120)], CancellationToken.None);
        Assert.Equal(3, _web.Hosts.Count(host => host == "shikimori.io"));
        Assert.Equal(1, _web.Hosts.Count(host => host == "api.hikka.io"));
        Assert.All(names.Values, name => Assert.InRange(name.Russian!.Length, 1, 160));
        Assert.EndsWith("…", names[1000].Russian, StringComparison.Ordinal);
    }

    [Fact]
    public async Task ABrokenSiteDoesntHideTheOtherAndIsLeftAloneForAWhile()
    {
        _web.Broken = "api.hikka.io";
        var book = await CreateAsync();
        Assert.Equal(new AnimeNames(null, "Русское 1"), (await book.GetAsync([1], CancellationToken.None))[1]);
        await book.GetAsync([1], CancellationToken.None);
        Assert.Equal(2, _web.Hosts.Count);
        _web.Broken = null;
        _clock.UtcNow += TimeSpan.FromMinutes(11);
        Assert.Equal("Українська 1", (await book.GetAsync([1], CancellationToken.None))[1].Ukrainian);
    }

    [Fact]
    public async Task ASlowSiteDoesntHoldThePage()
    {
        _web.Slow = true;
        var book = await CreateAsync(waitSeconds: 0);
        Assert.Empty(await book.GetAsync([1], CancellationToken.None));
    }

    private sealed class Clock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 26, 12, 0, 0, TimeSpan.Zero);
    }

    private sealed class Web : HttpMessageHandler, IHttpClientFactory
    {
        public System.Collections.Concurrent.ConcurrentQueue<string> Hosts { get; } = [];
        public string? Broken { get; set; }
        public bool KnowsSecond { get; set; }
        public bool Slow { get; set; }
        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            string host = request.RequestUri!.Host;
            Hosts.Enqueue(host);
            if (Slow)
                await Task.Delay(TimeSpan.FromSeconds(1), cancellationToken);
            if (host == Broken)
                return new HttpResponseMessage(HttpStatusCode.BadGateway);
            using var asked = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(cancellationToken));
            string answer;
            if (host == "api.hikka.io")
                answer = JsonSerializer.Serialize(asked.RootElement.GetProperty("mal_ids").EnumerateArray().Select(id => id.GetInt32())
                    .Select(id => id == 1 || id == 2 && KnowsSecond ? new { mal_id = id, title_ua = (string?)$"Українська {id}" } : id == 2 ? new { mal_id = id, title_ua = (string?)null } : null));
            else
            {
                string query = asked.RootElement.GetProperty("query").GetString()!;
                string[] ids = query.Split('"')[1].Split(',');
                Assert.InRange(ids.Length, 1, 50);
                answer = JsonSerializer.Serialize(new { data = new { animes = ids.Where(id => id != "3").Select(id => new { malId = id, russian = $"Русское {id}" + (id.Length > 3 ? new string('а', 300) : "") }) } });
            }
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(answer, System.Text.Encoding.UTF8, "application/json") };
        }
    }
}
