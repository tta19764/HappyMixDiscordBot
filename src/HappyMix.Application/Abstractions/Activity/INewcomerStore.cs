namespace HappyMix.Application.Abstractions.Activity;

/// <summary>Where a member who joined stands: waiting for an administrator, kept, temporary, or gone before anyone decided.</summary>
public enum NewcomerStatus
{
    Pending = 0,
    Regular = 1,
    Temporary = 2,
    Left = 3
}

/// <summary>
/// A member who joined a server and the administrators' decision about them. A temporary member is removed from the server
/// right away, or when they leave voice if they're in it; <see cref="RemovedAt"/> says when they were gone, and
/// <see cref="LeftThemself"/> whether they left on their own first. <see cref="WasTemporary"/> marks someone who was temporary
/// before and joined again.
/// </summary>
public sealed record Newcomer(ulong GuildId, ulong UserId, string Name, string? Username, string? AvatarUrl, DateTimeOffset JoinedAt,
    NewcomerStatus Status, bool WasTemporary, ulong? DecidedBy, DateTimeOffset? DecidedAt, DateTimeOffset? RemovedAt, bool LeftThemself,
    string? Error)
{
    /// <summary>Temporary and still in the server: waiting to leave voice, or the removal failed.</summary>
    public bool Waiting => Status == NewcomerStatus.Temporary && RemovedAt is null;
}

/// <summary>The join queue and the temporary members of each server (Newcomers).</summary>
public interface INewcomerStore
{
    /// <summary>
    /// Puts a member who joined in the queue. Someone already known starts over as pending; if they were temporary before,
    /// <see cref="Newcomer.WasTemporary"/> is set.
    /// </summary>
    Task JoinedAsync(ulong guildId, ulong userId, string name, string? username, string? avatarUrl, DateTimeOffset joinedAt,
        CancellationToken cancellationToken = default);

    /// <summary>The member left the server: a waiting temporary member counts as gone on their own, a pending one leaves the queue.</summary>
    Task LeftAsync(ulong guildId, ulong userId, DateTimeOffset at, CancellationToken cancellationToken = default);

    /// <summary>
    /// An administrator's decision (<see cref="NewcomerStatus.Regular"/> or <see cref="NewcomerStatus.Temporary"/>). Pending
    /// members can be decided, and a temporary member still in the server can be kept as regular. False when nothing changed.
    /// </summary>
    Task<bool> DecideAsync(ulong guildId, ulong userId, NewcomerStatus status, ulong adminId, DateTimeOffset at,
        CancellationToken cancellationToken = default);

    /// <summary>The temporary member was removed from the server.</summary>
    Task RemovedAsync(ulong guildId, ulong userId, DateTimeOffset at, CancellationToken cancellationToken = default);

    /// <summary>Removing the temporary member failed; the reason is shown until a later try works.</summary>
    Task FailedAsync(ulong guildId, ulong userId, string reason, CancellationToken cancellationToken = default);

    Task<Newcomer?> GetAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Everyone the server's queue has seen, newest join first.</summary>
    Task<IReadOnlyList<Newcomer>> ListAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Temporary members of every server who are still in it.</summary>
    Task<IReadOnlyList<Newcomer>> WaitingAsync(CancellationToken cancellationToken = default);

    Task<int> PendingCountAsync(ulong guildId, CancellationToken cancellationToken = default);
}
