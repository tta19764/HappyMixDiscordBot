using System.Net.Http.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace HappyMix.Bot.Services;

/// <summary>The newest Phasmophobia patch announced on Steam: its title, version (when the title has one), date and link.</summary>
public sealed record GamePatch(string Title, string? Version, DateTimeOffset Date, string Url);

/// <summary>
/// Reads the latest Phasmophobia patch from the game's Steam news (official announcements tagged as patch notes, or
/// titled like one). Kept for six hours; a failed read is kept for 15 minutes and returns null.
/// </summary>
public sealed partial class PhasmoPatches(IHttpClientFactory clients, ILogger<PhasmoPatches> logger) : IDisposable
{
    public const string AppId = "739630";
    private static readonly TimeSpan KeepFor = TimeSpan.FromHours(6), KeepFailureFor = TimeSpan.FromMinutes(15);
    private readonly SemaphoreSlim _gate = new(1, 1);
    private (DateTimeOffset At, GamePatch? Patch, bool Failed)? _saved;

    public async Task<GamePatch?> LatestAsync(CancellationToken ct)
    {
        if (Fresh(out var saved))
            return saved;
        await _gate.WaitAsync(ct);
        try
        {
            if (Fresh(out var again))
                return again;
            try
            {
                var news = await clients.CreateClient("SteamNews").GetFromJsonAsync<NewsResponse>(
                    $"https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid={AppId}&count=30&maxlength=1&feeds=steam_community_announcements", ct);
                var patch = Pick(news?.AppNews?.Items ?? []);
                _saved = (DateTimeOffset.UtcNow, patch, false);
                return patch;
            }
            catch (Exception error) when (error is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException && !ct.IsCancellationRequested)
            {
                LogFailed(logger, error.Message);
                _saved = (DateTimeOffset.UtcNow, null, true);
                return null;
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    public void Dispose() => _gate.Dispose();

    private bool Fresh(out GamePatch? patch)
    {
        patch = _saved?.Patch;
        return _saved is { } saved && DateTimeOffset.UtcNow - saved.At < (saved.Failed ? KeepFailureFor : KeepFor);
    }

    /// <summary>The newest item that is a patch: tagged "patchnotes", or titled with a version, "patch" or "hotfix".</summary>
    internal static GamePatch? Pick(IEnumerable<NewsItem> items) => items
        .Where(item => item.Tags?.Contains("patchnotes") == true || PatchTitle().IsMatch(item.Title))
        .OrderByDescending(item => item.Date)
        .Select(item => new GamePatch(item.Title, VersionIn(item.Title), DateTimeOffset.FromUnixTimeSeconds(item.Date), item.Url))
        .FirstOrDefault();

    internal static string? VersionIn(string title) => Version().Match(title) is { Success: true } match ? match.Groups[1].Value : null;

    [GeneratedRegex(@"\bv?\d+\.\d+(\.\d+)*\b|\bpatch\b|\bhotfix\b", RegexOptions.IgnoreCase)]
    private static partial Regex PatchTitle();

    [GeneratedRegex(@"\bv(\d+(?:\.\d+)+)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Version();

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not read Phasmophobia patches from Steam: {Reason}")]
    private static partial void LogFailed(ILogger logger, string reason);

    private sealed record NewsResponse([property: JsonPropertyName("appnews")] AppNews? AppNews);
    private sealed record AppNews([property: JsonPropertyName("newsitems")] NewsItem[] Items);
    internal sealed record NewsItem(string Title, string Url, long Date, [property: JsonPropertyName("tags")] string[]? Tags = null);
}

/// <summary>Whether a set of built-in data needs a look: a patch came out after the check, or the checked version is unknown.</summary>
public sealed record DataCheckStatus(HappyMix.Application.Phasmophobia.GameDataCheck Check, bool NeedsCheck)
{
    public static DataCheckStatus For(HappyMix.Application.Phasmophobia.GameDataCheck check, GamePatch? patch) =>
        new(check, check.GameVersion is null
            || (patch is not null && DateOnly.FromDateTime(patch.Date.UtcDateTime) >= check.CheckedOn && patch.Version != check.GameVersion));
}
