using System.Text.Json;
using HappyMix.Application.Abstractions.Inventory;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Steam;

/// <summary>
/// Daily exchange rates from the National Bank of Ukraine's open API (hryvnias per US dollar and per euro, no key needed),
/// for showing Steam's US dollar prices in euros and hryvnias.
/// </summary>
internal sealed partial class NbuExchangeRates(IHttpClientFactory clients, TimeProvider time, ILogger<NbuExchangeRates> logger) : IExchangeRateSource
{
    public const string HttpClientName = "NbuRates";

    public async Task<ExchangeRates?> GetAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            using var document = JsonDocument.Parse(await client.GetStringAsync(
                "https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json", cancellationToken));
            decimal? Rate(string code) => document.RootElement.EnumerateArray()
                .Where(entry => entry.TryGetProperty("cc", out var cc) && cc.GetString() == code && entry.TryGetProperty("rate", out _))
                .Select(entry => (decimal?)entry.GetProperty("rate").GetDecimal()).FirstOrDefault();
            return Rate("USD") is { } usd and > 0 && Rate("EUR") is { } eur and > 0
                ? new ExchangeRates(Math.Round(usd / eur, 6), usd, time.GetUtcNow())
                : null;
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException or FormatException)
        {
            LogFailed(logger, error);
            return null;
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Exchange rates couldn't be read from the National Bank of Ukraine")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
