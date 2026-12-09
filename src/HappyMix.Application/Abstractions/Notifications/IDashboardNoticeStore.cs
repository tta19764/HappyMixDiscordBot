namespace HappyMix.Application.Abstractions.Notifications;

/// <summary>Who sees a dashboard notice: one member (their user id), everyone in the server, or its administrators.</summary>
public static class NoticeAudience
{
    public const ulong Everyone = 0;
    public const ulong Admins = 1;
}

/// <summary>
/// A notice in the dashboard's bell. <see cref="Kind"/> picks the localized text (Notice_{Kind}) that <see cref="Args"/> fill
/// in; <see cref="Url"/> is where clicking it goes.
/// </summary>
public sealed record DashboardNotice(long Id, ulong GuildId, ulong Audience, string Kind, IReadOnlyList<string> Args, string? Url, DateTimeOffset At);

/// <summary>A member's notices in one server, newest first, and how many they haven't seen.</summary>
public sealed record NoticeInbox(IReadOnlyList<DashboardNotice> Notices, int Unread, long ReadUpTo);

/// <summary>Dashboard notices per server (DashboardNotices) and how far each member has read (DashboardNoticeReads).</summary>
public interface IDashboardNoticeStore
{
    /// <summary>
    /// Adds a notice. With a <paramref name="key"/>, a second notice with the same key in the server is ignored (a birthday
    /// or a match is announced once). Returns the new id, or 0 when it was a repeat.
    /// </summary>
    Task<long> AddAsync(ulong guildId, ulong audience, string kind, IReadOnlyList<string> args, string? url, DateTimeOffset at, string? key = null,
        CancellationToken cancellationToken = default);

    /// <summary>The newest notices for a member (their own, everyone's and, for administrators, the admins').</summary>
    Task<NoticeInbox> InboxAsync(ulong guildId, ulong userId, bool admin, int take, CancellationToken cancellationToken = default);

    /// <summary>Marks every notice up to now as seen by the member.</summary>
    Task MarkReadAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Deletes notices older than <paramref name="before"/>.</summary>
    Task PruneAsync(DateTimeOffset before, CancellationToken cancellationToken = default);
}
