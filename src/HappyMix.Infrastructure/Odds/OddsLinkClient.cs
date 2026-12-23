using System.Net;
using System.Text.Json;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Domain.Esports;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace HappyMix.Infrastructure.Odds;

public sealed class OddsLinkOptions
{
    public const string SectionName = "OddsLink";

    /// <summary>Free key from oddslink.app; empty: no coefficients. Never log this value.</summary>
    public string ApiKey { get; init; } = "";

    /// <summary>How long coefficients are kept. Two games every two hours stay under the free plan's 1,000 requests a month.</summary>
    public int RefreshMinutes { get; init; } = 120;
}

/// <summary>
/// Match winner coefficients from OddsLink. One request brings every upcoming series of a game; it is made only when someone
/// looks at the matches of a server that uses them, or while a bet there waits for a coefficient. Each team gets the middle one of all bookmakers.
/// </summary>
internal sealed partial class OddsLinkClient(IHttpClientFactory http, IOptions<OddsLinkOptions> options, TimeProvider clock, ILogger<OddsLinkClient> logger) : IBookmakerOdds, IDisposable
{
    public const string HttpClientName = "oddslink";
    /// <summary>Coefficients older than this are worse than none.</summary>
    private static readonly TimeSpan TooOld = TimeSpan.FromHours(6), Retry = TimeSpan.FromMinutes(15), RetrySpent = TimeSpan.FromHours(6);

    private sealed record Kept(IReadOnlyList<BookmakerLine> Lines, DateTimeOffset ReadAt, DateTimeOffset Next);

    private readonly Dictionary<Esport, Kept> _kept = [];
    private readonly SemaphoreSlim _one = new(1, 1);

    public bool Connected => options.Value.ApiKey.Length > 0;

    public async Task<IReadOnlyList<BookmakerLine>> LinesAsync(Esport game, CancellationToken cancellationToken = default)
    {
        if (!Connected || Sport(game) is not { } sport)
            return [];
        await _one.WaitAsync(cancellationToken);
        try
        {
            var now = clock.GetUtcNow();
            var kept = _kept.GetValueOrDefault(game);
            if (kept is null || kept.Next <= now)
            {
                try
                {
                    kept = new Kept(await ReadAsync(sport, cancellationToken), now, now + TimeSpan.FromMinutes(Math.Max(10, options.Value.RefreshMinutes)));
                }
                catch (Exception error) when (error is HttpRequestException or JsonException or InvalidOperationException or KeyNotFoundException or FormatException or TaskCanceledException
                                              && !cancellationToken.IsCancellationRequested)
                {
                    var status = (error as HttpRequestException)?.StatusCode;
                    Unread(logger, sport, (int?)status, error.GetType().Name);
                    kept = new Kept(kept?.Lines ?? [], kept?.ReadAt ?? DateTimeOffset.MinValue, now + (status == HttpStatusCode.TooManyRequests ? RetrySpent : Retry));
                }
                _kept[game] = kept;
            }
            return now - kept.ReadAt <= TimeSpan.FromMinutes(Math.Max(TooOld.TotalMinutes, options.Value.RefreshMinutes)) ? kept.Lines : [];
        }
        finally
        {
            _one.Release();
        }
    }

    public void Dispose() => _one.Dispose();

    private static string? Sport(Esport game) => game switch { Esport.CounterStrike2 => "cs2", Esport.Dota2 => "dota2", _ => null };

    private async Task<IReadOnlyList<BookmakerLine>> ReadAsync(string sport, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"v1/sports/{sport}/odds?markets=h2h&oddsFormat=decimal");
        request.Headers.Add("X-API-Key", options.Value.ApiKey);
        using var client = http.CreateClient(HttpClientName);
        using var response = await client.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        await using var body = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var document = await JsonDocument.ParseAsync(body, cancellationToken: cancellationToken);
        var lines = document.RootElement.EnumerateArray().Select(Line).OfType<BookmakerLine>().OrderBy(line => line.Start).ToArray();
        // Names what there is, so that a missing coefficient on the site can be explained.
        string series = string.Join("; ", lines.Select(line => $"{line.Home} – {line.Away} ({line.Start.UtcDateTime:dd.MM HH:mm})"));
        Read(logger, sport, lines.Length, series);
        return lines;
    }

    private static BookmakerLine? Line(JsonElement fixture)
    {
        string home = fixture.GetProperty("home_team").GetString() ?? "", away = fixture.GetProperty("away_team").GetString() ?? "";
        var prices = fixture.GetProperty("bookmakers").EnumerateArray().SelectMany(book => book.GetProperty("markets").EnumerateArray())
            // A market with a period is about one map.
            .Where(market => market.GetProperty("key").GetString() == "h2h" && !market.TryGetProperty("period", out _))
            .Select(market => market.GetProperty("outcomes").EnumerateArray().Where(outcome => outcome.GetProperty("price").ValueKind == JsonValueKind.Number)
                .ToLookup(outcome => outcome.GetProperty("name").GetString(), outcome => outcome.GetProperty("price").GetDecimal()))
            .Where(outcomes => outcomes[home].Any(price => price > 1) && outcomes[away].Any(price => price > 1))
            .Select(outcomes => (Home: outcomes[home].First(), Away: outcomes[away].First())).ToArray();
        return prices.Length == 0 ? null : new BookmakerLine(home, away, fixture.GetProperty("commence_time").GetDateTimeOffset(),
            Middle(prices.Select(price => price.Home)), Middle(prices.Select(price => price.Away)));
    }

    private static decimal Middle(IEnumerable<decimal> prices)
    {
        decimal[] sorted = prices.Order().ToArray();
        return Math.Max(1.01m, Math.Round((sorted[(sorted.Length - 1) / 2] + sorted[sorted.Length / 2]) / 2, 2));
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "OddsLink has coefficients for {Count} {Sport} series: {Series}")]
    private static partial void Read(ILogger logger, string sport, int count, string series);

    [LoggerMessage(Level = LogLevel.Warning, Message = "OddsLink coefficients for {Sport} could not be read (status {Status}, {Problem})")]
    private static partial void Unread(ILogger logger, string sport, int? status, string problem);
}
