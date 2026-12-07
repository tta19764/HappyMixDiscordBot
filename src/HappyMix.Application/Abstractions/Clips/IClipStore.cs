namespace HappyMix.Application.Abstractions.Clips;

/// <summary>An Outplayed clip someone posted in the server.</summary>
/// <param name="Game">The game's part of the link, e.g. phasmophobia.</param>
/// <param name="GameName">How the game is shown, e.g. Phasmophobia.</param>
/// <param name="ViewChannelId">
/// The channel whose members may see the clip: the message's channel, or a public thread's parent channel.
/// </param>
/// <param name="VideoUrl">The clip's MP4 on Outplayed, when its page named one.</param>
public sealed record OutplayedClip(ulong GuildId, string ClipId, string Game, string GameName, string Url, ulong ChannelId, ulong ViewChannelId,
    ulong MessageId, ulong AuthorId, DateTimeOffset PostedAt, string? VideoUrl, string? ImageUrl);

/// <summary>A listed clip, and whether it is a server favourite and one of the viewer's own favourites.</summary>
public sealed record ClipEntry(OutplayedClip Clip, bool Favorite, bool MyFavorite);

/// <summary>One game of the clip library and how many clips it has.</summary>
public sealed record ClipGame(string Game, string Name, int Count);

/// <summary>Which clips a page lists.</summary>
public enum ClipView
{
    All,
    /// <summary>The server's favourites.</summary>
    Favorites,
    /// <summary>The viewer's own clips.</summary>
    Mine,
    /// <summary>The viewer's personal favourites.</summary>
    MyFavorites
}

/// <param name="Channels">The channels the viewer can see; null for every channel (administrators).</param>
public sealed record ClipFilter(ulong ViewerId, ClipView View, IReadOnlyCollection<ulong>? Channels);

/// <summary>The server's Outplayed clips (OutplayedClips) and their favourites (ClipFavorites).</summary>
public interface IClipStore
{
    /// <summary>Saves the clip; false when the server already has it.</summary>
    Task<bool> AddAsync(OutplayedClip clip, CancellationToken cancellationToken = default);

    /// <summary>Whether the server has the clip, removed ones included, so a removed clip isn't saved again.</summary>
    Task<bool> ExistsAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default);

    /// <summary>A clip that wasn't removed.</summary>
    Task<OutplayedClip?> GetAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default);

    /// <summary>The games with clips the filter lists, most clips first.</summary>
    Task<IReadOnlyList<ClipGame>> GamesAsync(ulong guildId, ClipFilter filter, CancellationToken cancellationToken = default);

    /// <summary>Clips newest first, of one game or all, and how many there are in all.</summary>
    Task<(IReadOnlyList<ClipEntry> Clips, int Total)> ListAsync(ulong guildId, ClipFilter filter, string? game, int skip, int take,
        CancellationToken cancellationToken = default);

    /// <summary>Marks or unmarks a favourite: the person's own, or the server's when <paramref name="userId"/> is 0.</summary>
    Task SetFavoriteAsync(ulong guildId, string clipId, ulong userId, bool favorite, CancellationToken cancellationToken = default);

    /// <summary>Takes a clip out of the library for good; returns false when it wasn't there.</summary>
    Task<bool> RemoveAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default);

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
