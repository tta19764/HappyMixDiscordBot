using System.Net;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Domain.Esports;
using HappyMix.Infrastructure.Odds;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace HappyMix.Application.Tests.Matches;

public sealed class OddsLinkClientTests
{
    private const string Fixtures = """
        [{"id":"1","home_team":"Spirit","away_team":"Vitality","commence_time":"2026-12-10T18:00:00Z","bookmakers":[
            {"key":"a","markets":[{"key":"h2h","outcomes":[{"name":"Vitality","price":1.5},{"name":"Spirit","price":2.5}]},
                {"key":"h2h","period":"map1","outcomes":[{"name":"Spirit","price":9},{"name":"Vitality","price":9}]}]},
            {"key":"b","markets":[{"key":"h2h","outcomes":[{"name":"Spirit","price":2.7},{"name":"Vitality","price":1.44}]}]},
            {"key":"c","markets":[{"key":"h2h","outcomes":[{"name":"Spirit","price":30},{"name":"Vitality","price":1.46}]}]}]},
         {"id":"2","home_team":"A","away_team":"B","commence_time":"2026-12-10T18:00:00Z","bookmakers":[]}]
        """;

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Service(Func<HttpResponseMessage> answer) : HttpMessageHandler, IHttpClientFactory
    {
        public List<HttpRequestMessage> Asked { get; } = [];
        public HttpClient CreateClient(string name) => new(this, false) { BaseAddress = new Uri("https://oddslink.app/") };
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked.Add(request);
            return Task.FromResult(answer());
        }
    }

    private static OddsLinkClient Client(Service service, Clock clock, string key = "test") =>
        new(service, Options.Create(new OddsLinkOptions { ApiKey = key }), clock, NullLogger<OddsLinkClient>.Instance);

    [Fact]
    public async Task TheMiddleCoefficientIsReadOnceForTwoHours()
    {
        var clock = new Clock();
        using var service = new Service(() => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Fixtures) });
        using var client = Client(service, clock);
        var line = Assert.Single(await client.LinesAsync(Esport.CounterStrike2));
        Assert.Equal(new BookmakerLine("Spirit", "Vitality", new DateTimeOffset(2026, 12, 10, 18, 0, 0, TimeSpan.Zero), 2.7m, 1.46m), line);
        clock.Now += TimeSpan.FromMinutes(119);
        await client.LinesAsync(Esport.CounterStrike2);
        var request = Assert.Single(service.Asked);
        Assert.Equal("/v1/sports/cs2/odds?markets=h2h&oddsFormat=decimal", request.RequestUri!.PathAndQuery);
        Assert.Equal("test", request.Headers.GetValues("X-API-Key").Single());
        clock.Now += TimeSpan.FromMinutes(1);
        await client.LinesAsync(Esport.CounterStrike2);
        Assert.Equal(2, service.Asked.Count);
    }

    [Fact]
    public async Task WithoutAnAnswerTheLastCoefficientsStayForSixHours()
    {
        var clock = new Clock();
        bool down = false;
        using var service = new Service(() => down ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Fixtures) });
        using var client = Client(service, clock);
        await client.LinesAsync(Esport.Dota2);
        down = true;
        clock.Now += TimeSpan.FromHours(3);
        Assert.Single(await client.LinesAsync(Esport.Dota2));
        Assert.Single(await client.LinesAsync(Esport.Dota2));
        Assert.Equal(2, service.Asked.Count); // not asked again right away
        clock.Now += TimeSpan.FromHours(4);
        Assert.Empty(await client.LinesAsync(Esport.Dota2));
    }

    [Fact]
    public async Task WithoutAKeyNothingIsAsked()
    {
        using var service = new Service(() => throw new InvalidOperationException());
        using var client = Client(service, new Clock(), "");
        Assert.False(client.Connected);
        Assert.Empty(await client.LinesAsync(Esport.CounterStrike2));
        Assert.Empty(service.Asked);
    }
}
