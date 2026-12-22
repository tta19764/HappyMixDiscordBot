using HappyMix.Application.Abstractions.Guilds;

namespace HappyMix.Application.Abstractions.Esports;

/// <summary>What the deployment gives a game when a server hasn't chosen: teams, streams and team names for commands.</summary>
public sealed record GameSetup(IReadOnlyList<long> Teams, IReadOnlyList<string> TwitchChannels, IReadOnlyDictionary<string, long> TeamNames)
{
    public static GameSetup Empty { get; } = new([], [], new Dictionary<string, long>());
}

/// <summary>The deployment's esports defaults and limits, for the pages that show what "default" means.</summary>
public sealed record EsportsSetup(GameSetup CounterStrike2, GameSetup Dota2, int MaxTeams, int MaxTwitchChannels, CommunityDefaults Community)
{
    public static EsportsSetup BuiltIn { get; } = new(GameSetup.Empty, GameSetup.Empty, 20, 5, CommunityDefaults.Ukrainian);
}

public static class TwitchHandles
{
    /// <summary>The channel's handle from a handle or an https twitch.tv link; null when it is neither.</summary>
    public static string? Parse(string value)
    {
        string handle = value.Trim();
        if (Uri.TryCreate(handle, UriKind.Absolute, out var uri))
        {
            if (uri.Scheme != Uri.UriSchemeHttps ||
                (uri.Host != "twitch.tv" && uri.Host != "www.twitch.tv") ||
                uri.UserInfo.Length != 0 || !uri.IsDefaultPort)
                return null;

            handle = uri.AbsolutePath.Trim('/');
        }

        return handle.Length is > 0 and <= 25 &&
            handle.All(character => char.IsAsciiLetterOrDigit(character) || character == '_')
            ? handle.ToLowerInvariant()
            : null;
    }
}
