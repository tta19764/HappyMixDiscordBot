using System.Net;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Infrastructure.Steam;
using Microsoft.Extensions.Logging.Abstractions;

namespace HappyMix.Application.Tests.Inventory;

public sealed class ItemInspectionTests
{
    // A real Glock-18 with two stickers, the second one half scratched.
    private const string Certificate = "4252D4E0A6DB295A4662DD446A4072467AE6CF9AA74102BC4120474A4252984520484A4352D1635FF296B57C2AC040325ADC9703B7";
    private const string Icons = "https://cdn.steamstatic.com/apps/730/icons/econ/stickers/";
    private const string Html = $"""<br><div id="sticker_info"><center><img width=64 height=48 src="{Icons}a.png" title="Sticker: Move It"><img width=64 height=48 src="{Icons}b.png" title="Sticker: Surf&#39;s Up | Berlin 2019"><br>Sticker: Move It, Twistzz | Berlin 2019</center></div>""";
    private const string Charm = """<img width=64 height=48 src="https://elsewhere.example/c.png" title="Charm: Lil' Ava">""";

    [Fact]
    public void StickersAndCharmsAreReadWithHowScratchedTheyAre()
    {
        var extras = ItemInspection.Extras(Html + Charm, Certificate);
        Assert.Equal([(ExtraKind.Sticker, "Sticker | Move It", 0), (ExtraKind.Sticker, "Sticker | Surf's Up | Berlin 2019", 0.484), (ExtraKind.Charm, "Charm | Lil' Ava", 0)],
            extras.Select(extra => (extra.Kind, extra.MarketName, Math.Round(extra.Scraped, 3))));
        // Pictures come only from Steam.
        Assert.Equal([Icons + "a.png", Icons + "b.png", null], extras.Select(extra => extra.ImageUrl));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not hex")]
    [InlineData("4252D4E0A6DB295A4662")]
    [InlineData("00FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF")]
    [InlineData("0062FFFFFFFF0F0000000000")]
    public void AnUnreadableCertificateLeavesStickersNew(string? certificate) =>
        Assert.All(ItemInspection.Extras(Html, certificate), extra => Assert.Equal(0, extra.Scraped));

    private sealed class Steam(string body) : HttpMessageHandler, IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(this, false);
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body) });
    }

    [Fact]
    public async Task AnInventoryTellsTheFloatOfEachCopy()
    {
        using var steam = new Steam($$"""
            {"assets":[{"assetid":"1","classid":"5","instanceid":"0","amount":"1"},{"assetid":"2","classid":"5","instanceid":"0","amount":"1"},{"assetid":"3","classid":"6","instanceid":"0","amount":"1"}],
             "descriptions":[{"classid":"5","instanceid":"0","market_hash_name":"Glock","name":"Glock","marketable":1,"descriptions":[{"name":"sticker_info","value":{{System.Text.Json.JsonSerializer.Serialize(Html)}}}]},
                {"classid":"6","instanceid":"0","market_hash_name":"Case","name":"Case","marketable":1}],
             "asset_properties":[{"assetid":"1","asset_properties":[{"propertyid":1,"int_value":"579"},{"propertyid":2,"float_value":"0.154219642281532288"},{"propertyid":6,"string_value":"{{Certificate}}"}]},
                {"assetid":"2","asset_properties":[{"propertyid":2,"float_value":"7.93119979789480567e-05"}]}]}
            """);
        using var market = new SteamMarket(steam, NullLogger<SteamMarket>.Instance, TimeProvider.System);
        var items = (await market.GetInventoryAsync("1", InventoryGame.Cs2, "en", default)).Items;
        Assert.Equal([("Glock", 2, 2), ("Case", 1, 0)], items.Select(item => (item.MarketHashName, item.Count, item.Pieces.Count)));
        Assert.Equal([("1", 0.1542, 579), ("2", 0.0001, (int?)null)], items[0].Pieces.Select(piece => (piece.AssetId, Math.Round(piece.Wear!.Value, 4), piece.Pattern)));
        Assert.Equal([0, 0.484], items[0].Pieces[0].Extras.Select(extra => Math.Round(extra.Scraped, 3)));
    }
}
