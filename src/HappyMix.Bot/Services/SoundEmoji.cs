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

/// <summary>A server's own emoji: what to paste (&lt;:name:id&gt;), its name and picture.</summary>
public sealed record ServerEmote(string Code, string Name, string Url);

/// <summary>The server's own emoji, for the sound emoji picker.</summary>
public interface IServerEmotes
{
    IReadOnlyList<ServerEmote> List(ulong guildId);
}

internal sealed class DiscordServerEmotes(Discord.WebSocket.DiscordSocketClient client) : IServerEmotes
{
    public IReadOnlyList<ServerEmote> List(ulong guildId) => client.GetGuild(guildId) is { } guild
        ? guild.Emotes.Where(emote => emote.IsAvailable != false).OrderBy(emote => emote.Name, StringComparer.OrdinalIgnoreCase)
            .Select(emote => new ServerEmote(emote.ToString(), emote.Name, emote.Url)).ToArray()
        : [];
}
