using System.Net;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions;
using HappyMix.Infrastructure.Media;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace HappyMix.Application.Tests.Polls;

/// <summary>New episodes are asked about once an hour, and a catalog that fails doesn't make known ones disappear.</summary>
public sealed class EpisodeMemoryTests
{
    private static readonly MediaRef Show = new("tvmaze", "1");

    [Fact]
    public async Task AsksOnceAnHourAndKeepsTheAnswerWhenTheCatalogFails()
    {
        var clock = new Clock();
        using var web = new Web();
        using var catalog = new MediaCatalog(web, null!, new ConfigurationBuilder().Build(), clock, NullLogger<MediaCatalog>.Instance);
        Task<IReadOnlyList<MediaEpisode>> Ask() => catalog.EpisodesAsync(Show, clock.UtcNow.AddDays(-7), clock.UtcNow, CancellationToken.None);

        var both = await Task.WhenAll(Ask(), Ask());
        Assert.All(both, found => Assert.Equal(2, Assert.Single(found).Number));
        Assert.Equal(1, web.Asked);

        web.Broken = true;
        clock.UtcNow += TimeSpan.FromMinutes(61);
        Assert.Single(await Ask());
        Assert.Single(await Ask());
        Assert.Equal(2, web.Asked);

        web.Broken = false;
        clock.UtcNow += TimeSpan.FromMinutes(3);
        Assert.Single(await Ask());
        Assert.Equal(3, web.Asked);
    }

    [Fact]
    public async Task SomeoneWhoStopsWaitingLeavesTheAnswerForTheNext()
    {
        using var web = new Web { Hold = new TaskCompletionSource() };
        using var catalog = new MediaCatalog(web, null!, new ConfigurationBuilder().Build(), new Clock(), NullLogger<MediaCatalog>.Instance);
        var now = new Clock().UtcNow;
        using var patience = new CancellationTokenSource(20);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => catalog.EpisodesAsync(Show, now.AddDays(-7), now, patience.Token));
        web.Hold.SetResult();
        Assert.Single(await catalog.EpisodesAsync(Show, now.AddDays(-7), now, CancellationToken.None));
        Assert.Equal(1, web.Asked);
    }

    private sealed class Clock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);
    }

    private sealed class Web : HttpMessageHandler, IHttpClientFactory
    {
        public int Asked;
        public bool Broken { get; set; }
        public TaskCompletionSource? Hold { get; init; }
        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref Asked);
            if (Hold is not null)
                await Hold.Task;
            return Broken ? new HttpResponseMessage(HttpStatusCode.BadGateway) : new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""
                    [{"season":1,"number":1,"airstamp":"2026-12-01T20:00:00+00:00"},{"season":1,"number":2,"airstamp":"2026-12-18T20:00:00+00:00"},
                     {"season":1,"number":3,"airstamp":"2026-12-25T20:00:00+00:00"}]
                    """)
            };
        }
    }
}
