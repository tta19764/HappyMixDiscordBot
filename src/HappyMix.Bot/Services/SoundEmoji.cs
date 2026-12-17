using Discord;

namespace HappyMix.Bot.Services;

/// <summary>A sound's emoji for its Discord button: a Unicode emoji, a server emoji written as &lt;:name:id&gt;, or none.</summary>
public static class SoundEmoji
{
    public static IEmote? Parse(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return null;
        string value = text.Trim();
        if (Emote.TryParse(value, out var emote))
            return emote;
        return Emoji.TryParse(value, out var emoji) ? emoji : null;
    }

    /// <summary>Empty, or something Discord shows as an emoji.</summary>
    public static bool IsValid(string? text) => string.IsNullOrWhiteSpace(text) || (text.Trim().Length <= 64 && Parse(text) is not null);
}
