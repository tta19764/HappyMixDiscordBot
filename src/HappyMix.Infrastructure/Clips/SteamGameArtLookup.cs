using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Clips;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Clips;

/// <summary>
/// A game's small Steam picture, found with Steam's store search by the game's name. Only a result with the same name
/// (letters and digits compared) counts, so a game that isn't on Steam gets no picture rather than a wrong one; such a
/// game gets its icon from Discord's list of games instead, when Discord knows it.
/// </summary>
internal sealed partial class SteamGameArtLookup(IHttpClientFactory clients, DiscordGameIcons discordIcons, ILogger<SteamGameArtLookup> logger) : IGameArtLookup
{
    public const string HttpClientName = "SteamStoreSearch";

    public async Task<(bool Found, string? Url)> FindAsync(string gameName, CancellationToken cancellationToken = default)
    {
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            using var answer = await client.GetAsync(
                $"https://store.steampowered.com/api/storesearch/?term={Uri.EscapeDataString(gameName)}&l=english&cc=US", cancellationToken);
            if (!answer.IsSuccessStatusCode)
                return (false, null);
            using var document = JsonDocument.Parse(await answer.Content.ReadAsStringAsync(cancellationToken));
            return Pick(document.RootElement, gameName) is { } steam ? (true, steam) : await discordIcons.FindAsync(gameName, cancellationToken);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException)
        {
            LogFailed(logger, gameName, error.Message);
            return (false, null);
        }
    }

    /// <summary>The picture of the search result named like the game, or null.</summary>
    internal static string? Pick(JsonElement search, string gameName)
    {
        if (!search.TryGetProperty("items", out var items) || items.ValueKind != JsonValueKind.Array)
            return null;
        string wanted = Letters(gameName);
        foreach (var item in items.EnumerateArray())
            if (item.TryGetProperty("name", out var name) && Letters(name.GetString() ?? "") == wanted
                && item.TryGetProperty("tiny_image", out var image) && Uri.TryCreate(image.GetString(), UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps)
                return url.AbsoluteUri;
        return null;
    }

    private static string Letters(string value) => new(value.Where(char.IsLetterOrDigit).Select(letter => char.ToLower(letter, CultureInfo.InvariantCulture)).ToArray());

    [LoggerMessage(Level = LogLevel.Information, Message = "Couldn't look up a Steam picture for {Game}: {Reason}")]
    private static partial void LogFailed(ILogger logger, string game, string reason);
}
