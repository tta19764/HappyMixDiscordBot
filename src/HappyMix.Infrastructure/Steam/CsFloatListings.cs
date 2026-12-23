using System.Globalization;
using System.Net;
using System.Text.Json;
using HappyMix.Application.Abstractions.Inventory;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace HappyMix.Infrastructure.Steam;

public sealed class CsFloatOptions
{
    public const string SectionName = "CsFloat";

    /// <summary>Key from the Developer tab of a CSFloat profile; empty: no prices by float. Never log this value.</summary>
    public string ApiKey { get; init; } = "";
}

/// <summary>
/// Searches CSFloat's listings, which needs a key. Calls are spaced out; when CSFloat says it's too many, or refuses the key,
/// there are none for a while.
/// </summary>
internal sealed partial class CsFloatListings(IHttpClientFactory clients, IOptions<CsFloatOptions> options, TimeProvider time, ILogger<CsFloatListings> logger)
    : ICsFloatListings, IDisposable
{
    private static readonly TimeSpan Gap = TimeSpan.FromSeconds(2), LimitedFor = TimeSpan.FromMinutes(15), RefusedFor = TimeSpan.FromHours(1);
    private readonly SemaphoreSlim one = new(1, 1);
    private DateTimeOffset next = DateTimeOffset.MinValue, pausedUntil = DateTimeOffset.MinValue;

    public bool Enabled => !string.IsNullOrWhiteSpace(options.Value.ApiKey);

    public void Dispose() => one.Dispose();

    public async Task<ListingLookup> CheapestAsync(string marketHashName, double maxWear, CancellationToken cancellationToken)
    {
        if (!Enabled)
            return new ListingLookup(PriceLookupStatus.Failed, null, null);
        await one.WaitAsync(cancellationToken);
        try
        {
            var now = time.GetUtcNow();
            if (now < pausedUntil)
                return new ListingLookup(PriceLookupStatus.RateLimited, null, null);
            if (next > now)
                await Task.Delay(next - now, time, cancellationToken);
            next = time.GetUtcNow() + Gap;
            using var client = clients.CreateClient(CsFloatPrices.HttpClientName);
            using var request = new HttpRequestMessage(HttpMethod.Get, "https://csfloat.com/api/v1/listings?limit=1&type=buy_now&sort_by=lowest_price"
                + $"&max_float={maxWear.ToString("0.#################", CultureInfo.InvariantCulture)}&market_hash_name={Uri.EscapeDataString(marketHashName)}");
            request.Headers.TryAddWithoutValidation("Authorization", options.Value.ApiKey.Trim());
            using var answer = await client.SendAsync(request, cancellationToken);
            if (answer.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            {
                pausedUntil = time.GetUtcNow() + (answer.StatusCode == HttpStatusCode.TooManyRequests ? LimitedFor : RefusedFor);
                LogRefused(logger, (int)answer.StatusCode);
                return new ListingLookup(PriceLookupStatus.RateLimited, null, null);
            }
            answer.EnsureSuccessStatusCode();
            using var document = JsonDocument.Parse(await answer.Content.ReadAsStringAsync(cancellationToken));
            var listings = document.RootElement.GetProperty("data");
            if (listings.ValueKind != JsonValueKind.Array || listings.GetArrayLength() == 0)
                return new ListingLookup(PriceLookupStatus.NoPrice, null, null);
            var cheapest = listings[0];
            // Never take another item's price, should a filter be ignored.
            var item = cheapest.GetProperty("item");
            if (item.GetProperty("market_hash_name").GetString() != marketHashName || item.GetProperty("float_value").GetDouble() > maxWear + 1e-6)
                throw new JsonException("The listing isn't what was asked for.");
            return new ListingLookup(PriceLookupStatus.Ok, cheapest.GetProperty("price").GetInt64() / 100m, cheapest.GetProperty("id").GetString());
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested
            && error is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException or FormatException or KeyNotFoundException)
        {
            LogFailed(logger, error);
            return new ListingLookup(PriceLookupStatus.Failed, null, null);
        }
        finally
        {
            one.Release();
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "CSFloat refused a listing search with {Status}; trying again later")]
    private static partial void LogRefused(ILogger logger, int status);

    [LoggerMessage(Level = LogLevel.Warning, Message = "CSFloat's listings couldn't be read")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
