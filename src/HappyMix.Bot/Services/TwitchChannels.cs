using HappyMix.Application.Abstractions.Esports;
using HappyMix.Domain.Esports;

namespace HappyMix.Bot.Services;

internal static class TwitchChannels
{
    internal static string? GetHandle(string value) => TwitchHandles.Parse(value);

    internal static string Format(EsportsMatch match, IReadOnlyList<string> preferredChannels, string language = "en")
    {
        var channels = preferredChannels.Select(GetHandle).OfType<string>()
            .Distinct(StringComparer.Ordinal).ToArray();
        if (match.IsFinished || channels.Length == 0)
            return string.Empty;

        var matchChannels = (match.StreamUrls ?? []).Select(GetHandle).OfType<string>()
            .ToHashSet(StringComparer.Ordinal);
        var matching = channels.Where(matchChannels.Contains).ToArray();
        string label = NotificationText.Get(language, matching.Length > 0 ? "Notify_Watch" : "Notify_TwitchChannels");
        var links = (matching.Length > 0 ? matching : channels)
            .Select(handle => $"[{handle}](https://www.twitch.tv/{handle})");
        return $"\n{label}: {string.Join(" · ", links)}";
    }
}
