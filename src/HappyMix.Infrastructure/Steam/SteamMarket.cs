using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Inventory;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Steam;

/// <summary>
/// Public Steam inventories (<c>steamcommunity.com/inventory/…</c>) and Steam Community Market prices
/// (<c>market/priceoverview</c>, in US dollars). Steam allows only a few of these calls a minute from one address, so each
/// kind waits for its own gap after the previous call, and backs off for a while after a 429.
/// </summary>
internal sealed partial class SteamMarket(IHttpClientFactory clients, ILogger<SteamMarket> logger, TimeProvider time) : ISteamMarket, IDisposable
{
    public const string HttpClientName = "SteamMarket";
    private const int PageSize = 2000;
    private const int MaxPages = 3;
    private static readonly TimeSpan InventoryGap = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan PriceGap = TimeSpan.FromSeconds(4);
    private static readonly TimeSpan BackOff = TimeSpan.FromMinutes(15);
    private readonly Gate inventoryGate = new(), priceGate = new();

    public void Dispose()
    {
        inventoryGate.Dispose();
        priceGate.Dispose();
    }

    /// <summary>Steam's names of the dashboard languages.</summary>
    private static string SteamLanguage(string language) => language switch { "uk" => "ukrainian", "ru" => "russian", _ => "english" };

    public async Task<InventoryRead> GetInventoryAsync(string steamId, InventoryGame game, string language, CancellationToken cancellationToken)
    {
        var items = new Dictionary<string, InventoryItem>(StringComparer.Ordinal);
        var tagNames = new Dictionary<(string, string), TagName>();
        string? start = null;
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            for (int page = 0; page < MaxPages; page++)
            {
                if (!await inventoryGate.WaitAsync(InventoryGap, time, cancellationToken))
                    return new InventoryRead(InventoryStatus.Failed, [], RateLimited: true);
                string url = $"https://steamcommunity.com/inventory/{Uri.EscapeDataString(steamId)}/{(int)game}/2?l={SteamLanguage(language)}&count={PageSize}"
                    + (start is null ? "" : "&start_assetid=" + Uri.EscapeDataString(start));
                using var answer = await client.GetAsync(url, cancellationToken);
                if (answer.StatusCode == HttpStatusCode.TooManyRequests)
                {
                    inventoryGate.Pause(BackOff, time);
                    return new InventoryRead(InventoryStatus.Failed, [], RateLimited: true);
                }
                if (answer.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized)
                    return new InventoryRead(InventoryStatus.Private, []);
                answer.EnsureSuccessStatusCode();
                using var document = JsonDocument.Parse(await answer.Content.ReadAsStringAsync(cancellationToken));
                var root = document.RootElement;
                if (root.ValueKind != JsonValueKind.Object)
                    return new InventoryRead(InventoryStatus.Private, []);
                if (!root.TryGetProperty("assets", out var assets))
                    break; // an empty inventory has no assets
                var descriptions = new Dictionary<(string, string), JsonElement>();
                if (root.TryGetProperty("descriptions", out var list))
                    foreach (var description in list.EnumerateArray())
                        descriptions[(Text(description, "classid"), Text(description, "instanceid"))] = description;
                var properties = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
                if (game == InventoryGame.Cs2 && root.TryGetProperty("asset_properties", out var known) && known.ValueKind == JsonValueKind.Array)
                    foreach (var entry in known.EnumerateArray())
                        if (entry.TryGetProperty("asset_properties", out var own) && own.ValueKind == JsonValueKind.Array)
                            properties[Text(entry, "assetid")] = own;
                foreach (var asset in assets.EnumerateArray())
                {
                    if (!descriptions.TryGetValue((Text(asset, "classid"), Text(asset, "instanceid")), out var description))
                        continue;
                    string name = Text(description, "market_hash_name");
                    if (name.Length == 0)
                        continue;
                    int amount = int.TryParse(Text(asset, "amount"), out int parsed) ? Math.Max(1, parsed) : 1;
                    bool marketable = description.TryGetProperty("marketable", out var flag) && flag.ValueKind == JsonValueKind.Number && flag.GetInt32() == 1;
                    items[name] = items.TryGetValue(name, out var seen)
                        ? seen with { Count = seen.Count + amount, Marketable = seen.Marketable || marketable }
                        : new InventoryItem(steamId, game, name, Text(description, "name") is { Length: > 0 } shown ? shown : name,
                            Text(description, "icon_url") is { Length: > 0 } icon ? icon : null, amount, marketable)
                        {
                            Tags = ReadTags(description, game, language, tagNames)
                        };
                    if (game == InventoryGame.Cs2 && ReadPiece(Text(asset, "assetid"), name, description, properties) is { } piece)
                        items[name] = items[name] with { Pieces = [.. items[name].Pieces, piece] };
                }
                if (!(root.TryGetProperty("more_items", out var more) && more.ValueKind == JsonValueKind.Number && more.GetInt32() == 1)
                    || Text(root, "last_assetid") is not { Length: > 0 } last)
                    break;
                start = last;
            }
            return new InventoryRead(InventoryStatus.Ok, items.Values.ToArray()) { TagNames = tagNames.Values.ToArray() };
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException)
        {
            LogFailed(logger, "inventory", error);
            return new InventoryRead(InventoryStatus.Failed, []);
        }
    }

    public async Task<PriceLookup> GetPriceAsync(InventoryGame game, string marketHashName, CancellationToken cancellationToken)
    {
        try
        {
            if (!await priceGate.WaitAsync(PriceGap, time, cancellationToken))
                return new PriceLookup(PriceLookupStatus.RateLimited, null);
            using var client = clients.CreateClient(HttpClientName);
            using var answer = await client.GetAsync(
                $"https://steamcommunity.com/market/priceoverview/?appid={(int)game}&currency=1&market_hash_name={Uri.EscapeDataString(marketHashName)}",
                cancellationToken);
            if (answer.StatusCode == HttpStatusCode.TooManyRequests)
            {
                priceGate.Pause(BackOff, time);
                return new PriceLookup(PriceLookupStatus.RateLimited, null);
            }
            if (answer.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.InternalServerError)
                return new PriceLookup(PriceLookupStatus.NoPrice, null); // Steam answers 500 for names it doesn't know
            answer.EnsureSuccessStatusCode();
            using var document = JsonDocument.Parse(await answer.Content.ReadAsStringAsync(cancellationToken));
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object || !(root.TryGetProperty("success", out var success) && success.ValueKind == JsonValueKind.True))
                return new PriceLookup(PriceLookupStatus.NoPrice, null);
            decimal? price = InventoryValuation.ParsePrice(Text(root, "lowest_price")) ?? InventoryValuation.ParsePrice(Text(root, "median_price"));
            return new PriceLookup(price is null ? PriceLookupStatus.NoPrice : PriceLookupStatus.Ok, price);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException)
        {
            LogFailed(logger, "price", error);
            return new PriceLookup(PriceLookupStatus.Failed, null);
        }
    }

    /// <summary>
    /// An item's picture from its market page. Steam's market pages are now built on its servers without the old JSON
    /// listings, so the picture is the page's first Steam economy image.
    /// </summary>
    public async Task<IconLookup> GetIconAsync(InventoryGame game, string marketHashName, CancellationToken cancellationToken)
    {
        try
        {
            if (!await priceGate.WaitAsync(PriceGap, time, cancellationToken))
                return new IconLookup(PriceLookupStatus.RateLimited, null);
            using var client = clients.CreateClient(HttpClientName);
            using var answer = await client.GetAsync(
                $"https://steamcommunity.com/market/listings/{(int)game}/{Uri.EscapeDataString(marketHashName)}", cancellationToken);
            if (answer.StatusCode == HttpStatusCode.TooManyRequests)
            {
                priceGate.Pause(BackOff, time);
                return new IconLookup(PriceLookupStatus.RateLimited, null);
            }
            if (answer.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.InternalServerError)
                return new IconLookup(PriceLookupStatus.NoPrice, null);
            answer.EnsureSuccessStatusCode();
            return PageIcon(await answer.Content.ReadAsStringAsync(cancellationToken)) is { } icon
                ? new IconLookup(PriceLookupStatus.Ok, icon)
                : new IconLookup(PriceLookupStatus.NoPrice, null);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or InvalidOperationException)
        {
            LogFailed(logger, "icon", error);
            return new IconLookup(PriceLookupStatus.Failed, null);
        }
    }

    /// <summary>The icon hash of the first <c>…steamstatic.com/economy/image/{hash}</c> on a market page, or null.</summary>
    internal static string? PageIcon(string html) => EconomyImage().Match(html) is { Success: true } match ? match.Groups[1].Value : null;

    [GeneratedRegex(@"steamstatic\.com/economy/image/([A-Za-z0-9_-]{20,})", RegexOptions.CultureInvariant)]
    private static partial Regex EconomyImage();

    /// <summary>
    /// The tags of one item description, keeping what the read's language calls each category and value (and a rarity's
    /// colour) in <paramref name="names"/>.
    /// </summary>
    private static ItemTag[] ReadTags(JsonElement description, InventoryGame game, string language, Dictionary<(string, string), TagName> names)
    {
        if (!description.TryGetProperty("tags", out var tags) || tags.ValueKind != JsonValueKind.Array)
            return [];
        var found = new List<ItemTag>();
        foreach (var tag in tags.EnumerateArray())
        {
            string category = Text(tag, "category"), value = Text(tag, "internal_name");
            if (category.Length == 0 || value.Length == 0)
                continue;
            found.Add(new ItemTag(category, value));
            if (Text(tag, "localized_category_name") is { Length: > 0 } categoryName)
                names.TryAdd((category, ""), new TagName(game, category, "", language, categoryName, null));
            if (Text(tag, "localized_tag_name") is { Length: > 0 } valueName)
                names.TryAdd((category, value), new TagName(game, category, value, language, valueName,
                    Text(tag, "color") is { Length: 6 } color ? color.ToLowerInvariant() : null));
        }
        return found.Distinct().ToArray();
    }

    // Steam's numbers of what it tells about single items.
    private const string PatternProperty = "1", FloatProperty = "2", CertificateProperty = "6";

    /// <summary>The item's float, pattern and what is attached to it; null when it has none of them, like cases.</summary>
    private static ItemPiece? ReadPiece(string assetId, string name, JsonElement description, Dictionary<string, JsonElement> properties)
    {
        string? Property(string id, string value) => properties.TryGetValue(assetId, out var own)
            ? own.EnumerateArray().Where(entry => Text(entry, "propertyid") == id).Select(entry => Text(entry, value)).FirstOrDefault(text => text.Length > 0) : null;
        string html = description.TryGetProperty("descriptions", out var lines) && lines.ValueKind == JsonValueKind.Array
            ? string.Concat(lines.EnumerateArray().Where(line => Text(line, "name") is "sticker_info" or "keychain_info").Select(line => Text(line, "value"))) : "";
        string? certificate = Property(CertificateProperty, "string_value") is { } hex && hex.All(char.IsAsciiHexDigit) ? hex : null;
        var extras = ItemInspection.Extras(html, certificate);
        double? wear = double.TryParse(Property(FloatProperty, "float_value"), NumberStyles.Float, CultureInfo.InvariantCulture, out double value) ? value : null;
        int? pattern = int.TryParse(Property(PatternProperty, "int_value"), NumberStyles.None, CultureInfo.InvariantCulture, out int template) ? template : null;
        return assetId.Length == 0 || wear is null && extras.Count == 0 ? null
            : new ItemPiece(assetId, name, wear, pattern, extras) { Certificate = certificate };
    }

    private static string Text(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) ? value.ValueKind switch
        {
            JsonValueKind.String => value.GetString() ?? "",
            JsonValueKind.Number => value.GetRawText(),
            _ => ""
        } : "";

    /// <summary>One call at a time, at least a gap apart; after a 429, no calls until the pause ends.</summary>
    private sealed class Gate : IDisposable
    {
        private readonly SemaphoreSlim one = new(1, 1);
        private DateTimeOffset next = DateTimeOffset.MinValue;
        private DateTimeOffset pausedUntil = DateTimeOffset.MinValue;

        public async Task<bool> WaitAsync(TimeSpan gap, TimeProvider time, CancellationToken cancellationToken)
        {
            await one.WaitAsync(cancellationToken);
            try
            {
                var now = time.GetUtcNow();
                if (now < pausedUntil)
                    return false;
                if (next > now)
                    await Task.Delay(next - now, time, cancellationToken);
                next = time.GetUtcNow() + gap;
                return true;
            }
            finally
            {
                one.Release();
            }
        }

        public void Pause(TimeSpan span, TimeProvider time) => pausedUntil = time.GetUtcNow() + span;

        public void Dispose() => one.Dispose();
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Steam Community {What} lookup failed")]
    private static partial void LogFailed(ILogger logger, string what, Exception error);
}
