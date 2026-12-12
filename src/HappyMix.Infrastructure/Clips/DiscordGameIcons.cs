using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Clips;

/// <summary>
/// Square game icons from Discord's public list of games it detects (about 25,000, with games outside Steam such as
/// League of Legends or Valorant). The list is large, so it's read once in the background, kept as name → icon only,
/// and read again after a week.
/// </summary>
internal sealed partial class DiscordGameIcons(IHttpClientFactory clients, TimeProvider clock, ILogger<DiscordGameIcons> logger)
{
    public const string HttpClientName = "DiscordDetectableGames";
    private const string ListUrl = "https://discord.com/api/v9/applications/detectable";
    private static readonly TimeSpan KeepFor = TimeSpan.FromDays(7), RetryAfter = TimeSpan.FromMinutes(30);

    private readonly Lock gate = new();
    private Task<IReadOnlyDictionary<string, string>?>? loading;
    private DateTimeOffset loadedAt;

    /// <summary>Found: whether the list could be read (false to try again later); Url: the game's icon, null when it has none.</summary>
    public async Task<(bool Found, string? Url)> FindAsync(string gameName, CancellationToken cancellationToken)
    {
        Task<IReadOnlyDictionary<string, string>?> list;
        lock (gate)
        {
            var age = clock.GetUtcNow() - loadedAt;
            if (loading is null || (loading.IsCompleted && (age > KeepFor || (loading.Result is null && age > RetryAfter))))
            {
                loadedAt = clock.GetUtcNow();
                loading = Task.Run(LoadAsync, CancellationToken.None);
            }
            list = loading;
        }
        // The first read can take longer than a page waits; it goes on, and the next page gets the icons.
        var icons = await list.WaitAsync(cancellationToken);
        return icons is null ? (false, null) : (true, icons.GetValueOrDefault(Letters(gameName)));
    }

    private async Task<IReadOnlyDictionary<string, string>?> LoadAsync()
    {
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            using var answer = await client.GetAsync(ListUrl, HttpCompletionOption.ResponseHeadersRead);
            if (!answer.IsSuccessStatusCode)
            {
                string status = $"HTTP {(int)answer.StatusCode}";
                LogFailed(logger, status);
                return null;
            }
            await using var stream = await answer.Content.ReadAsStreamAsync();
            var icons = new Dictionary<string, string>(StringComparer.Ordinal);
            await foreach (var game in JsonSerializer.DeserializeAsyncEnumerable<DetectableGame>(stream))
                if (game is { Id: { Length: > 0 } id, Name: { Length: > 0 } name, Icon: { Length: > 0 } icon } && id.All(char.IsAsciiDigit) && icon.All(char.IsAsciiHexDigit))
                {
                    string url = $"https://cdn.discordapp.com/app-icons/{id}/{icon}.png?size=128";
                    foreach (string alias in (game.Aliases ?? []).Prepend(name))
                        icons.TryAdd(Letters(alias), url);
                }
            icons.Remove("");
            return icons;
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException or IOException)
        {
            LogFailed(logger, error.Message);
            return null;
        }
    }

    internal static string Letters(string value) => new(value.Where(char.IsLetterOrDigit).Select(letter => char.ToLower(letter, CultureInfo.InvariantCulture)).ToArray());

    private sealed record DetectableGame(
        [property: JsonPropertyName("id")] string? Id,
        [property: JsonPropertyName("name")] string? Name,
        [property: JsonPropertyName("icon_hash")] string? Icon,
        [property: JsonPropertyName("aliases")] string[]? Aliases);

    [LoggerMessage(Level = LogLevel.Information, Message = "Couldn't read Discord's list of games: {Reason}")]
    private static partial void LogFailed(ILogger logger, string reason);
}
