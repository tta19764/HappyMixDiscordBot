using System.Net;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Inventory;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Domain.Abstractions;
using HappyMix.Infrastructure.Steam;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace HappyMix.Application.Tests.Inventory;

public sealed class FloatPriceTests
{
    private const string Rifle = "AK-47 | Redline (Field-Tested)";
    private static readonly DateTimeOffset Start = new(2026, 12, 23, 12, 0, 0, TimeSpan.Zero);

    private sealed class Clock : TimeProvider, IClock
    {
        public DateTimeOffset Now { get; set; } = Start;
        public DateTimeOffset UtcNow => Now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Service(Func<HttpResponseMessage> answer) : HttpMessageHandler, IHttpClientFactory
    {
        public List<(string Url, string? Key)> Asked { get; } = [];
        public HttpClient CreateClient(string name) => new(this, false);
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked.Add((request.RequestUri!.AbsoluteUri, request.Headers.TryGetValues("Authorization", out var keys) ? keys.Single() : null));
            return Task.FromResult(answer());
        }
    }

    private static HttpResponseMessage Answer(string body, HttpStatusCode code = HttpStatusCode.OK) => new(code) { Content = new StringContent(body) };

    private static CsFloatListings Client(Service service, Clock clock, string key = "secret") =>
        new(service, Options.Create(new CsFloatOptions { ApiKey = key }), clock, NullLogger<CsFloatListings>.Instance);

    [Fact]
    public async Task TheCheapestListingWithAFloatAsGoodIsAsked()
    {
        using var service = new Service(() => Answer($$$"""{"data":[{"id":"77","price":3350,"item":{"market_hash_name":"{{{Rifle}}}","float_value":0.155}}],"cursor":"x"}"""));
        using var client = Client(service, new Clock());
        Assert.Equal(new ListingLookup(PriceLookupStatus.Ok, 33.5m, "77"), await client.CheapestAsync(Rifle, 0.16, default));
        Assert.Equal(("https://csfloat.com/api/v1/listings?limit=1&type=buy_now&sort_by=lowest_price&max_float=0.16&market_hash_name=AK-47%20%7C%20Redline%20%28Field-Tested%29", "secret"),
            Assert.Single(service.Asked));
    }

    [Theory]
    [InlineData("""{"data":[]}""", PriceLookupStatus.NoPrice)]
    [InlineData("""{"code":1}""", PriceLookupStatus.Failed)]
    [InlineData("""{"data":[{"id":"7","price":1,"item":{"market_hash_name":"Another","float_value":0.1}}]}""", PriceLookupStatus.Failed)]
    [InlineData("""{"data":[{"id":"7","price":1,"item":{"market_hash_name":"AK-47 | Redline (Field-Tested)","float_value":0.3}}]}""", PriceLookupStatus.Failed)]
    public async Task OtherAnswersGiveNoPrice(string body, PriceLookupStatus status)
    {
        using var service = new Service(() => Answer(body));
        using var client = Client(service, new Clock());
        Assert.Equal(new ListingLookup(status, null, null), await client.CheapestAsync(Rifle, 0.16, default));
    }

    [Theory]
    [InlineData(HttpStatusCode.TooManyRequests, 15)]
    [InlineData(HttpStatusCode.Forbidden, 60)]
    public async Task ARefusalPausesTheSearches(HttpStatusCode code, int minutes)
    {
        var clock = new Clock();
        using var service = new Service(() => Answer("{}", code));
        using var client = Client(service, clock);
        Assert.Equal(PriceLookupStatus.RateLimited, (await client.CheapestAsync(Rifle, 0.16, default)).Status);
        clock.Now += TimeSpan.FromMinutes(minutes - 1);
        await client.CheapestAsync(Rifle, 0.16, default);
        Assert.Single(service.Asked);
        clock.Now += TimeSpan.FromMinutes(1);
        await client.CheapestAsync(Rifle, 0.16, default);
        Assert.Equal(2, service.Asked.Count);
    }

    private sealed class Listings : ICsFloatListings
    {
        public bool Enabled { get; set; } = true;
        public ListingLookup Next { get; set; } = new(PriceLookupStatus.Ok, 30m, "1");
        public List<double> Asked { get; } = [];
        public Task<ListingLookup> CheapestAsync(string marketHashName, double maxWear, CancellationToken cancellationToken)
        {
            Asked.Add(maxWear);
            return Task.FromResult(Next);
        }
    }

    [Fact]
    public async Task EachFloatIsAskedOnceADayAndForgottenWithItsItem()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IInventoryStore>();
        var clock = new Clock();
        var listings = new Listings { Enabled = false };
        var handler = new FloatPriceHandlers(store, listings, clock);
        ItemPiece Piece(string id, double? wear, string name = Rifle) => new(id, name, wear, 1, []);
        Task HoldAsync(params ItemPiece[] pieces) => store.SaveScanAsync(new InventoryScan("1", InventoryGame.Cs2, InventoryStatus.Ok, Start, 1),
            [new("1", InventoryGame.Cs2, Rifle, Rifle, null, 3, true) { Pieces = [.. pieces.Where(piece => piece.MarketHashName == Rifle)] },
                new("1", InventoryGame.Cs2, "Locked", "Locked", null, 1, false) { Pieces = [.. pieces.Where(piece => piece.MarketHashName != Rifle)] }]);
        await HoldAsync(Piece("1", 0.2), Piece("2", 0.154219642281532288), Piece("3", null), Piece("4", 0.5, "Locked"));

        await handler.Handle(new RefreshFloatPricesCommand(), default);
        Assert.Empty(listings.Asked);
        listings.Enabled = true;
        await handler.Handle(new RefreshFloatPricesCommand(), default);
        clock.Now += TimeSpan.FromHours(23);
        await handler.Handle(new RefreshFloatPricesCommand(), default);
        Assert.Equal([0.154219642281532288, 0.2], listings.Asked);

        // No answer: the old price stays.
        clock.Now += TimeSpan.FromHours(2);
        listings.Next = new ListingLookup(PriceLookupStatus.Failed, null, null);
        await handler.Handle(new RefreshFloatPricesCommand(), default);
        Assert.All(await store.FloatPricesAsync(), price => Assert.Equal((30m, "1", clock.Now), (price.Price!.Value, price.ListingId, price.CheckedAt)));

        await HoldAsync(Piece("1", 0.2));
        await handler.Handle(new RefreshFloatPricesCommand(), default);
        Assert.Equal(0.2, Assert.Single(await store.FloatPricesAsync()).Wear);
    }
}
