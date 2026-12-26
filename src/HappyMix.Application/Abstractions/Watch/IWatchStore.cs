using HappyMix.Application.Abstractions.Media;

namespace HappyMix.Application.Abstractions.Watch;

public enum WatchStatus { Planned = 0, Watching = 1, Watched = 2, Dropped = 3 }

/// <summary>
/// A series, film or anime on a group's watchlist. For series and anime, <see cref="Season"/> and <see cref="Episode"/>
/// point at the next episode to watch. <see cref="PositionSeconds"/> is where the group stopped inside that episode
/// (or the film), when it wasn't watched to the end. <see cref="Source"/> and <see cref="ExternalId"/> link the item to
/// its catalog entry, when there is one.
/// </summary>
public sealed record WatchItem(
    Guid Id,
    ulong GuildId,
    Guid GroupId,
    string Kind,
    string Title,
    string? Url,
    string? ImageUrl,
    string? Source,
    string? ExternalId,
    WatchStatus Status,
    int Season,
    int Episode,
    int? PositionSeconds,
    ulong AddedBy,
    DateTimeOffset AddedAt,
    DateTimeOffset UpdatedAt,
    DateTimeOffset? FinishedAt);

/// <summary>
/// When a list hears about a new episode: never (<see cref="Off"/>), or <see cref="DelayDays"/> after it comes out,
/// at <see cref="AtMinute"/> (minutes after midnight, in the server's time zone) when set, else at the same time of day.
/// A dub that comes out the day after the original is a delay of one day.
/// </summary>
public sealed record WatchNotify(bool Off = false, int DelayDays = 0, int? AtMinute = null)
{
    public static readonly WatchNotify Default = new();
    public const int MaxDelayDays = 14;
}

/// <summary>
/// How a person hears about new episodes on their groups' lists: a mention in the group's channel (the default; a group
/// without a channel gives only the dashboard bell), a Discord DM, or not at all. Everything but Off also leaves a bell
/// notice on the dashboard.
/// </summary>
public enum EpisodeDeliveryMode
{
    GroupChannel = 0,
    Dm = 1,
    Off = 2
}

/// <summary>How a person hears about new episodes on their personal list: the dashboard bell (the default), a DM as well, or not at all.</summary>
public enum PersonalEpisodeMode
{
    Bell = 0,
    DmAndBell = 1,
    Off = 2
}

/// <summary>
/// A person's choices for group lists and for their personal list; <paramref name="GuildId"/> is the server whose bell
/// gets notices of their personal list.
/// </summary>
public sealed record EpisodeDelivery(ulong UserId, EpisodeDeliveryMode Mode = EpisodeDeliveryMode.GroupChannel, ulong? GuildId = null,
    PersonalEpisodeMode Personal = PersonalEpisodeMode.Bell);

public interface IWatchStore
{
    /// <summary>The saved choices of these people; anyone missing keeps the default.</summary>
    Task<IReadOnlyDictionary<ulong, EpisodeDelivery>> DeliveriesAsync(IEnumerable<ulong> userIds, CancellationToken cancellationToken = default);

    Task SaveDeliveryAsync(EpisodeDelivery delivery, CancellationToken cancellationToken = default);

    /// <summary>Series and anime with a catalog entry, planned or being watched, on every list (groups' and personal).</summary>
    Task<IReadOnlyList<WatchItem>> ListFollowedAsync(CancellationToken cancellationToken = default);

    /// <summary>The catalog entries of all titles on every list, except dropped ones.</summary>
    Task<IReadOnlyList<MediaRef>> ListCatalogedAsync(CancellationToken cancellationToken = default);

    /// <summary>The episode notice settings of the given items; items without saved settings are left out.</summary>
    Task<IReadOnlyDictionary<Guid, WatchNotify>> NotifyAsync(IEnumerable<Guid> itemIds, CancellationToken cancellationToken = default);

    Task SaveNotifyAsync(Guid itemId, WatchNotify notify, CancellationToken cancellationToken = default);

    /// <summary>Records that the item's list heard about the episode; false when it already had.</summary>
    Task<bool> MarkSentAsync(Guid itemId, int season, int episode, DateTimeOffset at, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<WatchItem>> ListAsync(ulong guildId, Guid groupId);
    Task<WatchItem?> GetAsync(ulong guildId, Guid itemId);

    /// <summary>Adds the item, or returns the existing one when the group already tracks the same catalog entry.</summary>
    Task<WatchItem> AddAsync(WatchItem item);
    Task SaveAsync(WatchItem item);
    Task<bool> RemoveAsync(ulong guildId, Guid itemId);
}
