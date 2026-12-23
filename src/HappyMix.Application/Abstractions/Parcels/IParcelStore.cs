namespace HappyMix.Application.Abstractions.Parcels;

/// <summary>Where a parcel is, in the few steps a person cares about. Saved as numbers: only add at the end.</summary>
public enum ParcelPhase
{
    /// <summary>Nova Poshta doesn't know the number (yet).</summary>
    NotFound = 0,
    /// <summary>The sender made the label but hasn't handed the parcel over.</summary>
    Created = 1,
    Moving = 2,
    /// <summary>A courier is bringing it.</summary>
    Courier = 3,
    /// <summary>It waits in the branch or the parcel locker.</summary>
    Ready = 4,
    Received = 5,
    /// <summary>Refused, sent back, not delivered or deleted by the sender.</summary>
    Problem = 6
}

/// <summary>What the member wants to be told about.</summary>
[Flags]
public enum ParcelNews
{
    None = 0,
    /// <summary>The member's key found a new parcel.</summary>
    Found = 1,
    Moving = 2,
    Ready = 4,
    Received = 8,
    Problem = 16,
    All = Found | Moving | Ready | Received | Problem
}

/// <summary>What Nova Poshta says about a parcel. The sender's name and phone are never kept.</summary>
/// <param name="StatusText">Nova Poshta's own words, in Ukrainian.</param>
/// <param name="Point">The branch or parcel locker it goes to.</param>
/// <param name="Contents">What is inside, as the sender wrote it; only with details.</param>
/// <param name="DeliveryCost">What the delivery costs, in hryvnias.</param>
/// <param name="GoodsCost">What the receiver pays for the goods themselves; only with details.</param>
/// <param name="ReceiverPays">Whether the receiver pays for the delivery.</param>
/// <param name="Paid">Whether it is paid already; null when Nova Poshta doesn't say.</param>
/// <param name="PaidStorageFrom">From this day keeping it in the branch costs money.</param>
/// <param name="HasDetails">Nova Poshta gave the private part too: it knew the phone or the key.</param>
public sealed record ParcelState(ParcelPhase Phase, int StatusCode, string? StatusText, string? FromCity, string? ToCity, string? Point, string? Contents,
    decimal? DeliveryCost, decimal? GoodsCost, bool? ReceiverPays, bool? Paid, decimal? Weight, DateTimeOffset? SentAt, DateTimeOffset? ExpectedAt,
    DateTimeOffset? ReceivedAt, DateOnly? PaidStorageFrom, bool HasDetails)
{
    public static readonly ParcelState Unknown = new(ParcelPhase.NotFound, 3, null, null, null, null, null, null, null, null, null, null, null, null, null, null, false);
}

public enum ParcelStopWhen { Passed, Now, Next }

/// <summary>One step of the way.</summary>
/// <param name="Name">Nova Poshta's own words, in the language of the road.</param>
/// <param name="HasTime">False when only the day is known.</param>
public sealed record ParcelStop(string Name, string? Place, DateTimeOffset? At, bool HasTime, ParcelStopWhen When);

/// <summary>Every step of a parcel, oldest first, with the ones still ahead.</summary>
/// <param name="Size">Length, width and height in centimetres, as 20×15×10.</param>
/// <param name="VolumeWeight">The weight counted from the size, in kilograms.</param>
public sealed record ParcelRoad(string Language, DateTimeOffset AskedAt, IReadOnlyList<ParcelStop> Stops, string? Size, decimal? VolumeWeight);

/// <summary>A parcel one member follows. Nobody else sees it.</summary>
/// <param name="GuildId">The server it was added on, for the dashboard bell.</param>
/// <param name="Phone">The phone on this parcel, encrypted, when it isn't the member's saved one.</param>
/// <param name="ByKey">Found by the member's key instead of typed in.</param>
/// <param name="ChangedAt">When its phase last changed.</param>
public sealed record Parcel(Guid Id, ulong UserId, ulong GuildId, string Number, string? Label, string? Phone, bool ByKey, DateTimeOffset AddedAt,
    DateTimeOffset ChangedAt, DateTimeOffset? CheckedAt, ParcelState State);

/// <summary>What a member gave to see more, and what they want to be told. The phone and the key are encrypted.</summary>
/// <param name="KeyRejected">Nova Poshta no longer takes the key.</param>
public sealed record ParcelAccess(ulong UserId, ulong GuildId, string? Phone, string? Key, bool KeyRejected, DateTimeOffset? KeyCheckedAt, ParcelNews News, bool Dm, bool Bell)
{
    public static ParcelAccess Default(ulong userId, ulong guildId) => new(userId, guildId, null, null, false, null, ParcelNews.All, true, true);
}

/// <summary>Parcels (Parcels) and what each member gave and chose (ParcelUsers).</summary>
public interface IParcelStore
{
    /// <summary>The member's parcels, without the ones they removed.</summary>
    Task<IReadOnlyList<Parcel>> ListAsync(ulong userId, CancellationToken cancellationToken = default);

    Task<Parcel?> FindAsync(ulong userId, Guid id, CancellationToken cancellationToken = default);

    /// <summary>The road as it was last seen, or null.</summary>
    Task<ParcelRoad?> RoadAsync(Guid id, CancellationToken cancellationToken = default);

    Task SaveRoadAsync(Guid id, ParcelRoad road, CancellationToken cancellationToken = default);

    /// <summary>Everyone's parcels that aren't received or removed.</summary>
    Task<IReadOnlyList<Parcel>> OnTheWayAsync(CancellationToken cancellationToken = default);

    /// <summary>Numbers the member removed: their key shouldn't bring them back.</summary>
    Task<IReadOnlySet<string>> RemovedAsync(ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Adds a parcel; one the member removed before comes back. False when they follow the number already.</summary>
    Task<bool> AddAsync(Parcel parcel, CancellationToken cancellationToken = default);

    /// <summary>Saves only what Nova Poshta said, so a name changed meanwhile stays.</summary>
    Task SaveStateAsync(Guid id, ParcelState state, DateTimeOffset changedAt, DateTimeOffset checkedAt, CancellationToken cancellationToken = default);

    Task<bool> SetLabelAsync(ulong userId, Guid id, string? label, CancellationToken cancellationToken = default);

    Task<bool> SetPhoneAsync(ulong userId, Guid id, string? phone, CancellationToken cancellationToken = default);

    Task<bool> SetRemovedAsync(ulong userId, Guid id, bool removed, CancellationToken cancellationToken = default);

    /// <summary>Deletes received, removed and never found parcels that haven't changed since <paramref name="before"/>.</summary>
    Task PruneAsync(DateTimeOffset before, CancellationToken cancellationToken = default);

    Task<ParcelAccess?> AccessAsync(ulong userId, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ParcelAccess>> AccessesAsync(CancellationToken cancellationToken = default);

    Task SaveAccessPhoneAsync(ulong userId, ulong guildId, string? phone, CancellationToken cancellationToken = default);

    Task SaveAccessKeyAsync(ulong userId, ulong guildId, string? key, DateTimeOffset? checkedAt, CancellationToken cancellationToken = default);

    /// <summary>How the last use of the key went; ignored when the member has another key by now.</summary>
    Task SaveKeyCheckAsync(ulong userId, string key, bool rejected, DateTimeOffset checkedAt, CancellationToken cancellationToken = default);

    Task SaveNewsAsync(ulong userId, ulong guildId, ParcelNews news, bool dm, bool bell, CancellationToken cancellationToken = default);
}

/// <summary>Encrypts phones and keys before they are saved.</summary>
public interface ISecretBox
{
    string Protect(string secret);

    /// <summary>The secret, or null when it can't be read any more.</summary>
    string? Reveal(string? box);
}

public enum ParcelAnswerStatus { Ok, KeyRejected, Failed }

/// <param name="Parcels">By number.</param>
public sealed record ParcelAnswer(ParcelAnswerStatus Status, IReadOnlyDictionary<string, ParcelState> Parcels)
{
    public static ParcelAnswer Of(ParcelAnswerStatus status) => new(status, new Dictionary<string, ParcelState>());
}

/// <param name="Road">Null when Nova Poshta answered but shows no road, as for received parcels.</param>
public sealed record ParcelRoadAnswer(ParcelAnswerStatus Status, ParcelRoad? Road);

/// <summary>Nova Poshta's public API.</summary>
public interface IParcelTracker
{
    /// <summary>The most numbers one question may have.</summary>
    const int MostAtOnce = 100;

    /// <summary>Where these parcels are. Works without a key; the right phone brings what is inside and what to pay.</summary>
    Task<ParcelAnswer> TrackAsync(IReadOnlyCollection<(string Number, string? Phone)> parcels, CancellationToken cancellationToken);

    /// <summary>The way of one parcel, step by step, in English, Ukrainian or Russian.</summary>
    Task<ParcelRoadAnswer> RoadAsync(string number, string language, CancellationToken cancellationToken);

    /// <summary>Parcels sent to the owner of the key in the last 30 days.</summary>
    Task<ParcelAnswer> IncomingAsync(string key, CancellationToken cancellationToken);
}

public enum ParcelMessage { Found, Moving, Ready, Received, Problem, KeyStopped, Test }

/// <param name="Parcel">Null for messages that aren't about one.</param>
public sealed record ParcelNotice(ulong UserId, ulong GuildId, ParcelMessage Message, Parcel? Parcel, bool Dm, bool Bell);

/// <summary>Tells members about their parcels.</summary>
public interface IParcelNotifier
{
    Task TellAsync(ParcelNotice notice, CancellationToken cancellationToken);

    /// <summary>Sends a sample DM now. False when Discord doesn't deliver it.</summary>
    Task<bool> TestAsync(ulong userId, CancellationToken cancellationToken);
}
