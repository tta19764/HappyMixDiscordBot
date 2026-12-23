using System.Net;
using HappyMix.Infrastructure.Steam;
using Microsoft.Extensions.Logging.Abstractions;

namespace HappyMix.Application.Tests.Inventory;

public sealed class CsFloatPricesTests
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 23, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Service : HttpMessageHandler, IHttpClientFactory
    {
        public HttpStatusCode Code { get; set; } = HttpStatusCode.OK;
        public string Body { get; set; } = """[{"market_hash_name":"Kilowatt Case","quantity":5,"min_price":8},{"market_hash_name":"Gone","quantity":0,"min_price":0}]""";
        public int Asked { get; private set; }
        public HttpClient CreateClient(string name) => new(this, false);
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked++;
            return Task.FromResult(new HttpResponseMessage(Code) { Content = new StringContent(Body) });
        }
    }

    [Fact]
    public async Task TheListIsReadOnceAnHourInCents()
    {
        var clock = new Clock();
        using var service = new Service();
        using var prices = new CsFloatPrices(service, clock, NullLogger<CsFloatPrices>.Instance);
        var list = await prices.GetAsync(default);
        Assert.Equal([new KeyValuePair<string, decimal>("Kilowatt Case", 0.08m)], list!.Prices);
        clock.Now += TimeSpan.FromMinutes(59);
        await prices.GetAsync(default);
        Assert.Equal(1, service.Asked);
        clock.Now += TimeSpan.FromMinutes(1);
        Assert.Equal(clock.Now, (await prices.GetAsync(default))!.ReadAt);
        Assert.Equal(2, service.Asked);
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, "[]")]
    [InlineData(HttpStatusCode.OK, """{"code":1}""")]
    [InlineData(HttpStatusCode.OK, "[{}]")]
    public async Task WithoutAnAnswerTheLastListStaysForADay(HttpStatusCode code, string body)
    {
        var clock = new Clock();
        using var service = new Service();
        using var prices = new CsFloatPrices(service, clock, NullLogger<CsFloatPrices>.Instance);
        var first = await prices.GetAsync(default);
        (service.Code, service.Body) = (code, body);
        clock.Now += TimeSpan.FromHours(2);
        Assert.Same(first, await prices.GetAsync(default));
        // Not asked again right away.
        await prices.GetAsync(default);
        Assert.Equal(2, service.Asked);
        clock.Now += TimeSpan.FromHours(22);
        Assert.Null(await prices.GetAsync(default));
    }
}
