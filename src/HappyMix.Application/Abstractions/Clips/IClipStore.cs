namespace HappyMix.Application.Abstractions.Clips;

/// <summary>An Outplayed clip someone posted in the server.</summary>
/// <param name="Game">The game's part of the link, e.g. phasmophobia.</param>
/// <param name="GameName">How the game is shown, e.g. Phasmophobia.</param>
/// <param name="ViewChannelId">
/// The channel whose members may see the clip: the message's channel, or a public thread's parent channel.
/// </param>
/// <param name="VideoUrl">The clip's MP4 on Outplayed, when its page named one.</param>
/// <param name="ImageUrl">The clip's thumbnail on Outplayed.</param>
/// <param name="LengthSeconds">How long the clip is, read from the video; null when it couldn't be.</param>
public sealed record OutplayedClip(ulong GuildId, string ClipId, string Game, string GameName, string Url, ulong ChannelId, ulong ViewChannelId,
    ulong MessageId, ulong AuthorId, DateTimeOffset PostedAt, string? VideoUrl, string? ImageUrl, int? LengthSeconds = null);

/// <summary>A listed clip, its game's picture, and whether it is a server favourite and one of the viewer's own.</summary>
public sealed record ClipEntry(OutplayedClip Clip, bool Favorite, bool MyFavorite, string? GameImageUrl = null);

/// <summary>One game of the clip library, its picture (Steam's, when the game is there) and how many clips it has.</summary>
public sealed record ClipGame(string Game, string Name, int Count, string? ImageUrl = null);

/// <summary>Someone who posted clips the page could list, and how many.</summary>
public sealed record ClipAuthor(ulong UserId, int Count);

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
/// <param name="Author">Only clips this member posted.</param>
/// <param name="Since">Only clips posted at or after this moment.</param>
/// <param name="Until">Only clips posted before this moment.</param>
/// <param name="Oldest">Oldest first instead of newest first.</param>
public sealed record ClipFilter(ulong ViewerId, ClipView View, IReadOnlyCollection<ulong>? Channels, ulong? Author = null,
    DateTimeOffset? Since = null, DateTimeOffset? Until = null, bool Oldest = false);

/// <summary>The server's Outplayed clips (OutplayedClips), their favourites (ClipFavorites) and game pictures (ClipGameArt).</summary>
public interface IClipStore
{
    /// <summary>Saves the clip; false when the server already has it.</summary>
    Task<bool> AddAsync(OutplayedClip clip, CancellationToken cancellationToken = default);

    /// <summary>Whether the server has the clip, removed ones included, so a removed clip isn't saved again.</summary>
    Task<bool> ExistsAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default);

    /// <summary>A clip that wasn't removed.</summary>
    Task<OutplayedClip?> GetAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default);

    /// <summary>A clip that wasn't removed, with its game's picture and whether it is a favorite of the server and of the viewer.</summary>
    Task<ClipEntry?> FindAsync(ulong guildId, string clipId, ulong viewerId, CancellationToken cancellationToken = default);

    /// <summary>The games with clips the filter lists, most clips first.</summary>
    Task<IReadOnlyList<ClipGame>> GamesAsync(ulong guildId, ClipFilter filter, CancellationToken cancellationToken = default);

    /// <summary>Who posted the clips the filter lists (its author left out), most clips first.</summary>
    Task<IReadOnlyList<ClipAuthor>> AuthorsAsync(ulong guildId, ClipFilter filter, CancellationToken cancellationToken = default);

    /// <summary>Clips in the filter's order, of one game or all, and how many there are in all.</summary>
    Task<(IReadOnlyList<ClipEntry> Clips, int Total)> ListAsync(ulong guildId, ClipFilter filter, string? game, int skip, int take,
        CancellationToken cancellationToken = default);

    /// <summary>Marks or unmarks a favourite: the person's own, or the server's when <paramref name="userId"/> is 0.</summary>
    Task SetFavoriteAsync(ulong guildId, string clipId, ulong userId, bool favorite, CancellationToken cancellationToken = default);

    /// <summary>Takes a clip out of the library for good; returns false when it wasn't there.</summary>
    Task<bool> RemoveAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default);

    /// <summary>Removes the clips of a deleted Discord message; returns how many.</summary>
    Task<int> RemoveMessageAsync(ulong guildId, ulong messageId, CancellationToken cancellationToken = default);

    /// <summary>Whether the game's picture was looked up already (it may have none).</summary>
    Task<bool> HasGameArtAsync(string game, CancellationToken cancellationToken = default);

    Task SetGameArtAsync(string game, string? imageUrl, DateTimeOffset checkedAt, CancellationToken cancellationToken = default);

    /// <summary>The pictures already looked up for these games (null: the game has none), and when.</summary>
    Task<IReadOnlyDictionary<string, (string? Url, DateTimeOffset CheckedAt)>> GameArtAsync(IReadOnlyCollection<string> games,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Clips of every server not checked since <paramref name="checkedBefore"/>, never-checked ones first, then the longest
    /// unchecked. Hidden (missing) clips are included, so they come back when Outplayed has them again.
    /// </summary>
    Task<IReadOnlyList<OutplayedClip>> DueForCheckAsync(DateTimeOffset checkedBefore, int take, CancellationToken cancellationToken = default);

    /// <summary>
    /// Records a check: a found clip is shown again with its refreshed video and thumbnail; a missing one is hidden once it
    /// was missing <paramref name="hideAfter"/> checks in a row; an unknown answer changes only the check time.
    /// </summary>
    Task RecordCheckAsync(ulong guildId, string clipId, ClipCheck check, DateTimeOffset checkedAt, int hideAfter,
        CancellationToken cancellationToken = default);
}

/// <summary>How posting a clip in a channel went.</summary>
public enum ClipRepost { Posted, NotAllowed, TooSoon, Failed }

/// <summary>What a check of an Outplayed clip found.</summary>
public enum ClipReach
{
    /// <summary>Outplayed didn't answer clearly (down, slow, an error): nothing changes.</summary>
    Unknown,
    Reachable,
    /// <summary>The clip's page or video is gone.</summary>
    Missing
}

/// <summary>A clip check's answer, with the page's current video and thumbnail when the clip was found.</summary>
public sealed record ClipCheck(ClipReach Reach, OutplayedMedia? Media = null);

/// <summary>The video, thumbnail and length of an Outplayed clip.</summary>
public sealed record OutplayedMedia(string? VideoUrl, string? ImageUrl, int? LengthSeconds = null);

/// <summary>Reads an Outplayed clip page for its video.</summary>
public interface IOutplayedMedia
{
    /// <summary>Null when the page couldn't be read.</summary>
    Task<OutplayedMedia?> GetAsync(string url, CancellationToken cancellationToken = default);

    /// <summary>Whether the clip's page and video are still on Outplayed; the length is read too when <paramref name="withLength"/>.</summary>
    Task<ClipCheck> CheckAsync(string url, bool withLength, CancellationToken cancellationToken = default);
}

/// <summary>Finds a game's picture by its name (on Steam).</summary>
public interface IGameArtLookup
{
    /// <summary>Found: whether the lookup worked (false to try again later); Url: the picture, null when the game has none.</summary>
    Task<(bool Found, string? Url)> FindAsync(string gameName, CancellationToken cancellationToken = default);
}
