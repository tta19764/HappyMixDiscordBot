namespace HappyMix.Application.Abstractions.Live;

/// <summary>Where a game was seen: Steam's "now playing" or Discord's "Playing" status.</summary>
[Flags]
public enum PlaySources { None = 0, Steam = 1, Discord = 2 }

/// <summary>
/// A member's choices about what they play. Showing it to the server is on until they turn it off; each source can be
/// turned off on its own. <see cref="Hidden"/> holds games (normalized names) that are never counted.
/// </summary>
public sealed record PlaySettings(ulong UserId, bool Share = true, bool UseSteam = true, bool UseDiscord = true, IReadOnlyList<string>? Hidden = null)
{
    public IReadOnlyList<string> HiddenGames => Hidden ?? [];

    public bool Uses(string source) => source == "steam" ? UseSteam : source != "discord" || UseDiscord;
}

/// <summary>The one game a member is playing now, merged from Steam and Discord, since when and when a source last saw it.</summary>
public sealed record PlayingNow(ulong UserId, string Game, PlaySources Sources, DateTimeOffset Started, DateTimeOffset Seen);

/// <summary>Play settings (PlaySettings) and each member's merged current game (PlayingNow).</summary>
public interface IPlayTimelineStore
{
    /// <summary>The member's settings; the defaults when they never changed them.</summary>
    Task<PlaySettings> GetSettingsAsync(ulong userId);
    /// <summary>Members who chose not to show what they play.</summary>
    Task<IReadOnlySet<ulong>> ListNotSharingAsync();
    Task SaveSettingsAsync(PlaySettings settings);
    Task<PlayingNow?> GetNowAsync(ulong userId);
    /// <summary>Everyone playing now, or only these members.</summary>
    Task<IReadOnlyList<PlayingNow>> ListNowAsync(IReadOnlyCollection<ulong>? userIds = null);
    Task SaveNowAsync(PlayingNow playing);
    Task RemoveNowAsync(ulong userId);
}
