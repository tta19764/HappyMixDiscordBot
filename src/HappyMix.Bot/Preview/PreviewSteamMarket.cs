using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using HappyMix.Application.Abstractions.Inventory;

namespace HappyMix.Bot.Preview;

/// <summary>
/// The Steam Community for the preview: public inventories (<c>steamcommunity.com/inventory/…</c>) and market prices
/// (<c>market/priceoverview</c>) are answered here from a small made-up catalog, so the inventory page works without the
/// network. Prices move a little each day; a name not in the catalog has no price. Item pictures are drawn by
/// <see cref="Picture"/> at /preview/items/{index}.svg. The National Bank of Ukraine's exchange rates are answered too.
/// Every other request passes through.
/// </summary>
internal sealed class PreviewSteamMarket : DelegatingHandler
{
    /// <summary>The catalog: game, market name, US dollar price, and whether it can be sold.</summary>
    public static readonly (InventoryGame Game, string Name, decimal Price, bool Marketable)[] Catalog =
    [
        (InventoryGame.Cs2, "★ Karambit | Doppler (Factory New)", 820.00m, true),
        (InventoryGame.Cs2, "AWP | Asiimov (Field-Tested)", 96.50m, true),
        (InventoryGame.Cs2, "AK-47 | Redline (Field-Tested)", 14.20m, true),
        (InventoryGame.Cs2, "Glock-18 | Water Elemental (Minimal Wear)", 6.75m, true),
        (InventoryGame.Cs2, "Operation Riptide Case", 8.90m, true),
        (InventoryGame.Cs2, "Recoil Case", 0.42m, true),
        (InventoryGame.Cs2, "Sticker | Natus Vincere (Holo) | Paris 2023", 3.10m, true),
        (InventoryGame.Cs2, "Sealed Graffiti | GGWP (Shark White)", 0.05m, true),
        (InventoryGame.Cs2, "Service Medal 2024", 0m, false),
        (InventoryGame.Dota2, "Golden Basher Blades", 35.00m, true),
        (InventoryGame.Dota2, "Fractal Horns of Inner Abysm", 11.50m, true),
        (InventoryGame.Dota2, "Manifold Paradox", 28.40m, true),
        (InventoryGame.Dota2, "Treasure of the Crimson Witness 2024", 1.20m, true),
        (InventoryGame.Dota2, "Mace of Aeons", 4.60m, true),
        (InventoryGame.Dota2, "Battle Pass Courier", 0m, false)
    ];

    /// <summary>The steady price of a catalog item on a day: a few percent up or down from its base price.</summary>
    public static decimal PriceOn(string name, decimal price, DateOnly day)
    {
        int seed = name.Aggregate(17, (hash, c) => unchecked(hash * 31 + c));
        double wave = Math.Sin(day.DayNumber / 4.0 + (seed & 0xff)) * 0.04 + Math.Sin(day.DayNumber / 17.0 + (seed >> 8 & 0xff)) * 0.06;
        return Math.Round(price * (decimal)(1 + wave), 2);
    }

    /// <summary>What a preview Steam account holds: a steady pick from the catalog (accounts ending in 04 have private inventories).</summary>
    public static IReadOnlyList<Holding> Holdings(string steamId, InventoryGame game)
    {
        int seed = (int)(ulong.Parse(steamId, CultureInfo.InvariantCulture) % 1000);
        return Catalog.Select((item, index) => (item, index)).Where(pair => pair.item.Game == game)
            .Where(pair => (pair.index * 7 + seed * 3) % 5 != 0 || pair.item.Price < 1 || seed == 0)
            .Select(pair => new Holding(pair.index, pair.item.Price < 5 ? 1 + (pair.index + seed) % 6 : 1)).ToArray();
    }

    public readonly record struct Holding(int Index, int Count);

    public static string Icon(int index) => $"/preview/items/{index}.svg";

    /// <summary>A made-up item picture: the game's colors and the item's initials.</summary>
    public static string Picture(int index)
    {
        var item = Catalog[index];
        (string from, string to) = item.Game == InventoryGame.Cs2 ? ("#f4a340", "#6b3b12") : ("#e0553f", "#3a1410");
        string initials = string.Concat(item.Name.TrimStart('★', ' ').Split(' ', '|', '-').Where(word => word.Length > 0 && char.IsLetterOrDigit(word[0]))
            .Take(2).Select(word => char.ToUpperInvariant(word[0])));
        return $"""
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="{from}"/><stop offset="1" stop-color="{to}"/></linearGradient></defs>
            <rect width="96" height="96" rx="14" fill="url(#g)"/><path d="M14 70 L48 18 L82 70 Z" fill="#fff" opacity=".12"/>
            <text x="48" y="60" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">{initials}</text></svg>
            """;
    }

    public static bool IsPrivate(string steamId) => steamId.EndsWith("04", StringComparison.Ordinal);

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri;
        if (uri is { Host: "bank.gov.ua" } && uri.AbsolutePath.Contains("exchange", StringComparison.Ordinal))
            return Task.FromResult(Json(new JsonArray(new JsonObject { ["cc"] = "USD", ["rate"] = 41.82 }, new JsonObject { ["cc"] = "EUR", ["rate"] = 43.65 })));
        if (uri is null || uri.Host != "steamcommunity.com")
            return base.SendAsync(request, cancellationToken);
        string[] parts = uri.AbsolutePath.Trim('/').Split('/');
        if (parts is ["inventory", var steamId, var app, "2"] && int.TryParse(app, out int appId))
            return Task.FromResult(IsPrivate(steamId) ? new HttpResponseMessage(HttpStatusCode.Forbidden) : Json(Inventory(steamId, (InventoryGame)appId)));
        if (parts is ["market", "listings", var listingApp, var listingName, "render"])
        {
            int index = Array.FindIndex(Catalog, entry => ((int)entry.Game).ToString(CultureInfo.InvariantCulture) == listingApp && entry.Name == Uri.UnescapeDataString(listingName));
            return Task.FromResult(Json(index < 0 ? new JsonObject { ["success"] = true, ["assets"] = new JsonArray() } : new JsonObject
            {
                ["success"] = true,
                ["assets"] = new JsonObject { [listingApp] = new JsonObject { ["2"] = new JsonObject { ["1"] = new JsonObject { ["icon_url"] = Icon(index) } } } }
            }));
        }
        if (parts is ["market", "priceoverview"])
        {
            var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
            var item = Catalog.FirstOrDefault(entry => entry.Name == query["market_hash_name"] && (int)entry.Game == int.Parse(query["appid"] ?? "0", CultureInfo.InvariantCulture));
            if (item.Name is null || !item.Marketable)
                return Task.FromResult(Json(new JsonObject { ["success"] = false }));
            decimal price = PriceOn(item.Name, item.Price, DateOnly.FromDateTime(DateTime.UtcNow));
            return Task.FromResult(Json(new JsonObject
            {
                ["success"] = true, ["lowest_price"] = "$" + price.ToString("N2", CultureInfo.GetCultureInfo("en-US")),
                ["volume"] = "123", ["median_price"] = "$" + (price * 1.02m).ToString("N2", CultureInfo.GetCultureInfo("en-US"))
            }));
        }
        return base.SendAsync(request, cancellationToken);
    }

    private static JsonObject Inventory(string steamId, InventoryGame game)
    {
        var assets = new JsonArray();
        var descriptions = new JsonArray();
        long asset = 30_000_000_000L;
        foreach (var (index, count) in Holdings(steamId, game))
        {
            var item = Catalog[index];
            string classId = (4_000_000 + index).ToString(CultureInfo.InvariantCulture);
            descriptions.Add(new JsonObject
            {
                ["classid"] = classId, ["instanceid"] = "0", ["market_hash_name"] = item.Name, ["name"] = item.Name.TrimStart('★', ' '),
                ["marketable"] = item.Marketable ? 1 : 0, ["tradable"] = 1, ["icon_url"] = Icon(index)
            });
            for (int copy = 0; copy < count; copy++)
                assets.Add(new JsonObject { ["appid"] = (int)game, ["contextid"] = "2", ["assetid"] = (asset++).ToString(CultureInfo.InvariantCulture),
                    ["classid"] = classId, ["instanceid"] = "0", ["amount"] = "1" });
        }
        return new JsonObject { ["assets"] = assets, ["descriptions"] = descriptions, ["total_inventory_count"] = assets.Count, ["success"] = 1 };
    }

    private static HttpResponseMessage Json(JsonNode body) =>
        new(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
}
