namespace HappyMix.Application.Abstractions.Clips;

/// <summary>An Outplayed clip someone posted in the server.</summary>
/// <param name="Game">The game's part of the link, e.g. phasmophobia.</param>
/// <param name="GameName">How the game is shown, e.g. Phasmophobia.</param>
/// <param name="VideoUrl">The clip's MP4 on Outplayed, when its page named one.</param>
public sealed record OutplayedClip(ulong GuildId, string ClipId, string Game, string GameName, string Url, ulong ChannelId, ulong MessageId,
    ulong AuthorId, DateTimeOffset PostedAt, string? VideoUrl, string? ImageUrl);

/// <summary>One game of the clip library and how many clips it has.</summary>
public sealed record ClipGame(string Game, string Name, int Count);

/// <summary>The server's Outplayed clips (OutplayedClips).</summary>
public interface IClipStore
{
    /// <summary>Saves the clip; false when the server already has it.</summary>
    Task<bool> AddAsync(OutplayedClip clip, CancellationToken cancellationToken = default);

    Task<bool> ExistsAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default);

    /// <summary>The games with clips, most clips first.</summary>
    Task<IReadOnlyList<ClipGame>> GamesAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Clips newest first, of one game or all, and how many there are in all.</summary>
    Task<(IReadOnlyList<OutplayedClip> Clips, int Total)> ListAsync(ulong guildId, string? game, int skip, int take,
        CancellationToken cancellationToken = default);

    /// <summary>Removes the clips of a deleted Discord message; returns how many.</summary>
    Task<int> RemoveMessageAsync(ulong guildId, ulong messageId, CancellationToken cancellationToken = default);
}

/// <summary>The video and preview picture an Outplayed clip page names.</summary>
public sealed record OutplayedMedia(string? VideoUrl, string? ImageUrl);

/// <summary>Reads an Outplayed clip page for its video.</summary>
public interface IOutplayedMedia
{
    /// <summary>Null when the page couldn't be read.</summary>
    Task<OutplayedMedia?> GetAsync(string url, CancellationToken cancellationToken = default);
}
