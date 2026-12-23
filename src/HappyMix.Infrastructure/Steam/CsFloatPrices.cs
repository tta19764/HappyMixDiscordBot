using System.Text.Json;
using HappyMix.Application.Abstractions.Inventory;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Steam;

/// <summary>
/// CSFloat's public price list (every CS2 item in one answer, no key needed). It's read only while someone looks, at most
/// once an hour, and kept in memory.
/// </summary>
internal sealed partial class CsFloatPrices(IHttpClientFactory clients, TimeProvider time, ILogger<CsFloatPrices> logger) : ICsFloatPrices, IDisposable
{
    public const string HttpClientName = "CsFloat";
    private static readonly TimeSpan Fresh = TimeSpan.FromHours(1), Usable = TimeSpan.FromDays(1), RetryAfter = TimeSpan.FromMinutes(5);
    private readonly SemaphoreSlim one = new(1, 1);
    private volatile CsFloatPriceList? last;
    private DateTimeOffset retryAt = DateTimeOffset.MinValue;

    public void Dispose() => one.Dispose();

    public async Task<CsFloatPriceList?> GetAsync(CancellationToken cancellationToken)
    {
        if (last is { } known && time.GetUtcNow() - known.ReadAt < Fresh)
            return known;
        await one.WaitAsync(cancellationToken);
        try
        {
            var now = time.GetUtcNow();
            if ((last is null || now - last.ReadAt >= Fresh) && now >= retryAt)
            {
                if (await ReadAsync(cancellationToken) is { Count: > 0 } prices)
                    last = new CsFloatPriceList(prices, now);
                else
                    retryAt = now + RetryAfter;
            }
            return last is { } list && now - list.ReadAt < Usable ? list : null;
        }
        finally
        {
            one.Release();
        }
    }

    private async Task<Dictionary<string, decimal>?> ReadAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            await using var answer = await client.GetStreamAsync("https://csfloat.com/api/v1/listings/price-list", cancellationToken);
            using var document = await JsonDocument.ParseAsync(answer, cancellationToken: cancellationToken);
            var prices = new Dictionary<string, decimal>(StringComparer.Ordinal);
            foreach (var entry in document.RootElement.EnumerateArray())
                if (entry.GetProperty("market_hash_name").GetString() is { Length: > 0 } name && entry.GetProperty("min_price").GetInt64() is > 0 and var cents)
                    prices[name] = cents / 100m;
            return prices;
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested
            && error is HttpRequestException or IOException or TaskCanceledException or JsonException or InvalidOperationException or FormatException
                or KeyNotFoundException)
        {
            LogFailed(logger, error);
            return null;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "CSFloat's price list couldn't be read")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
