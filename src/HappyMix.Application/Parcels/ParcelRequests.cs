using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Parcels;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Parcels;

/// <param name="Phone">The saved phone with most digits hidden.</param>
/// <param name="HasKey">There is a key, though Nova Poshta may not take it any more.</param>
public sealed record ParcelOverview(IReadOnlyList<Parcel> Parcels, ParcelAccess Access, string? Phone, bool HasKey);

public sealed record GetParcelsQuery(ulong UserId, ulong GuildId) : IQuery<ParcelOverview>;

/// <summary>Follows a parcel and asks about it at once.</summary>
public sealed record AddParcelCommand(ulong UserId, ulong GuildId, string? Number, string? Label, string? Phone) : ICommand<Parcel>;

public sealed record RenameParcelCommand(ulong UserId, ulong GuildId, Guid Id, string? Label) : ICommand;

/// <summary>Sets the phone on one parcel (null: the saved one counts again) and asks again.</summary>
public sealed record SetParcelPhoneCommand(ulong UserId, ulong GuildId, Guid Id, string? Phone) : ICommand;

public sealed record RemoveParcelCommand(ulong UserId, ulong GuildId, Guid Id) : ICommand;

public sealed record RestoreParcelCommand(ulong UserId, ulong GuildId, Guid Id) : ICommand;

/// <summary>Saves the member's own phone, or forgets it, and asks about their parcels again.</summary>
public sealed record SavePhoneCommand(ulong UserId, ulong GuildId, string? Phone) : ICommand;

/// <summary>Tries the key, saves it when Nova Poshta takes it, and returns how many parcels it added.</summary>
public sealed record ConnectParcelKeyCommand(ulong UserId, ulong GuildId, string? Key) : ICommand<int>;

public sealed record ForgetParcelKeyCommand(ulong UserId, ulong GuildId) : ICommand;

public sealed record SaveParcelNewsCommand(ulong UserId, ulong GuildId, ParcelNews News, bool Dm, bool Bell) : ICommand;

/// <summary>Asks about the member's parcels now. They are looking at the page, so no messages are sent.</summary>
public sealed record CheckMyParcelsCommand(ulong UserId, ulong GuildId) : ICommand;

/// <summary>Asks for the road of one parcel. Nova Poshta hides it once a parcel is received, so the last one seen is kept; null when there is none.</summary>
public sealed record AskParcelRoadCommand(ulong UserId, Guid Id, string Language) : ICommand<ParcelRoad?>;

/// <summary>Asks about everyone's parcels; run by a job. Returns the messages to send.</summary>
public sealed record CheckParcelsCommand : ICommand<IReadOnlyList<ParcelNotice>>;

internal sealed class ParcelHandlers(IParcelStore store, IParcelTracker tracker, ISecretBox secrets, IClock clock) :
    IQueryHandler<GetParcelsQuery, ParcelOverview>, ICommandHandler<AddParcelCommand, Parcel>, ICommandHandler<RenameParcelCommand>,
    ICommandHandler<SetParcelPhoneCommand>, ICommandHandler<RemoveParcelCommand>, ICommandHandler<RestoreParcelCommand>, ICommandHandler<SavePhoneCommand>,
    ICommandHandler<ConnectParcelKeyCommand, int>, ICommandHandler<ForgetParcelKeyCommand>, ICommandHandler<SaveParcelNewsCommand>,
    ICommandHandler<CheckMyParcelsCommand>, ICommandHandler<AskParcelRoadCommand, ParcelRoad?>,
    ICommandHandler<CheckParcelsCommand, IReadOnlyList<ParcelNotice>>
{
    private static readonly ErrorDescriptor BadNumber = new("Parcels.Number", "Parcels_BadNumber");
    private static readonly ErrorDescriptor BadPhone = new("Parcels.Phone", "Parcels_BadPhone");
    private static readonly ErrorDescriptor BadKey = new("Parcels.Key", "Parcels_BadKey");
    private static readonly ErrorDescriptor Rejected = new("Parcels.KeyRejected", "Parcels_KeyRejected");
    private static readonly ErrorDescriptor NoAnswer = new("Parcels.NoAnswer", "Parcels_NoAnswer");
    private static readonly ErrorDescriptor TooMany = new("Parcels.TooMany", "Parcels_TooMany");
    private static readonly ErrorDescriptor Twice = new("Parcels.Twice", "Parcels_Twice");
    private static readonly ErrorDescriptor Gone = new("Parcels.Gone", "Parcels_Gone");

    public async Task<Result<ParcelOverview>> Handle(GetParcelsQuery query, CancellationToken cancellationToken)
    {
        var access = await AccessAsync(query.UserId, query.GuildId, cancellationToken);
        return new ParcelOverview(await store.ListAsync(query.UserId, cancellationToken), access, ParcelRules.Masked(secrets.Reveal(access.Phone)), access.Key is not null);
    }

    public async Task<Result<Parcel>> Handle(AddParcelCommand command, CancellationToken cancellationToken)
    {
        if (ParcelRules.Number(command.Number) is not { } number)
            return Result.Failure<Parcel>(BadNumber);
        string? phone = null;
        if (!string.IsNullOrWhiteSpace(command.Phone) && (phone = ParcelRules.Phone(command.Phone)) is null)
            return Result.Failure<Parcel>(BadPhone);
        if (await FullAsync(command.UserId, cancellationToken))
            return Result.Failure<Parcel>(TooMany);
        var access = await AccessAsync(command.UserId, command.GuildId, cancellationToken);
        var answer = await tracker.TrackAsync([(number, phone ?? secrets.Reveal(access.Phone))], cancellationToken);
        var now = clock.UtcNow;
        var parcel = new Parcel(Guid.NewGuid(), command.UserId, command.GuildId, number, Label(command.Label), phone is null ? null : secrets.Protect(phone), false, now, now,
            answer.Status == ParcelAnswerStatus.Ok ? now : null, answer.Parcels.GetValueOrDefault(number) ?? ParcelState.Unknown);
        if (!await store.AddAsync(parcel, cancellationToken))
            return Result.Failure<Parcel>(Twice);
        // One that was removed before comes back with its old id.
        return Result.Success((await store.ListAsync(command.UserId, cancellationToken)).First(item => item.Number == number));
    }

    public async Task<Result> Handle(RenameParcelCommand command, CancellationToken cancellationToken) =>
        Found(await store.SetLabelAsync(command.UserId, command.Id, Label(command.Label), cancellationToken));

    public async Task<Result> Handle(SetParcelPhoneCommand command, CancellationToken cancellationToken)
    {
        string? phone = null;
        if (!string.IsNullOrWhiteSpace(command.Phone) && (phone = ParcelRules.Phone(command.Phone)) is null)
            return Result.Failure(BadPhone);
        if (!await store.SetPhoneAsync(command.UserId, command.Id, phone is null ? null : secrets.Protect(phone), cancellationToken))
            return Result.Failure(Gone);
        if (await store.FindAsync(command.UserId, command.Id, cancellationToken) is { } parcel)
            await TrackAsync([parcel], new Dictionary<ulong, ParcelAccess> { [command.UserId] = await AccessAsync(command.UserId, command.GuildId, cancellationToken) }, null, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(RemoveParcelCommand command, CancellationToken cancellationToken) =>
        Found(await store.SetRemovedAsync(command.UserId, command.Id, true, cancellationToken));

    public async Task<Result> Handle(RestoreParcelCommand command, CancellationToken cancellationToken) =>
        await FullAsync(command.UserId, cancellationToken) ? Result.Failure(TooMany) : Found(await store.SetRemovedAsync(command.UserId, command.Id, false, cancellationToken));

    public async Task<Result> Handle(SavePhoneCommand command, CancellationToken cancellationToken)
    {
        string? phone = null;
        if (!string.IsNullOrWhiteSpace(command.Phone) && (phone = ParcelRules.Phone(command.Phone)) is null)
            return Result.Failure(BadPhone);
        await store.SaveAccessPhoneAsync(command.UserId, command.GuildId, phone is null ? null : secrets.Protect(phone), cancellationToken);
        if (phone is not null)
            await CheckMineAsync(command.UserId, command.GuildId, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<int>> Handle(ConnectParcelKeyCommand command, CancellationToken cancellationToken)
    {
        if (ParcelRules.Key(command.Key) is not { } key)
            return Result.Failure<int>(BadKey);
        var answer = await tracker.IncomingAsync(key, cancellationToken);
        if (answer.Status != ParcelAnswerStatus.Ok)
            return Result.Failure<int>(answer.Status == ParcelAnswerStatus.KeyRejected ? Rejected : NoAnswer);
        await store.SaveAccessKeyAsync(command.UserId, command.GuildId, secrets.Protect(key), clock.UtcNow, cancellationToken);
        var access = await AccessAsync(command.UserId, command.GuildId, cancellationToken);
        int before = (await store.ListAsync(command.UserId, cancellationToken)).Count;
        await TakeAsync(access, answer, null, cancellationToken);
        return (await store.ListAsync(command.UserId, cancellationToken)).Count - before;
    }

    public async Task<Result> Handle(ForgetParcelKeyCommand command, CancellationToken cancellationToken)
    {
        await store.SaveAccessKeyAsync(command.UserId, command.GuildId, null, null, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(SaveParcelNewsCommand command, CancellationToken cancellationToken)
    {
        await store.SaveNewsAsync(command.UserId, command.GuildId, command.News & ParcelNews.All, command.Dm, command.Bell, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(CheckMyParcelsCommand command, CancellationToken cancellationToken) =>
        await CheckMineAsync(command.UserId, command.GuildId, cancellationToken) ? Result.Success() : Result.Failure(NoAnswer);

    public async Task<Result<ParcelRoad?>> Handle(AskParcelRoadCommand command, CancellationToken cancellationToken)
    {
        if (await store.FindAsync(command.UserId, command.Id, cancellationToken) is not { } parcel)
            return Result.Failure<ParcelRoad?>(Gone);
        var saved = await store.RoadAsync(parcel.Id, cancellationToken);
        if (saved is not null && saved.Language == command.Language && clock.UtcNow - saved.AskedAt < ParcelRules.RoadStays)
            return Result.Success<ParcelRoad?>(saved);
        var answer = await tracker.RoadAsync(parcel.Number, command.Language, cancellationToken);
        if (answer.Road is { } road)
            await store.SaveRoadAsync(parcel.Id, road, cancellationToken);
        else if (saved is null && answer.Status != ParcelAnswerStatus.Ok)
            return Result.Failure<ParcelRoad?>(NoAnswer);
        return Result.Success(answer.Road ?? saved);
    }

    public async Task<Result<IReadOnlyList<ParcelNotice>>> Handle(CheckParcelsCommand command, CancellationToken cancellationToken)
    {
        var notices = new List<ParcelNotice>();
        var accesses = (await store.AccessesAsync(cancellationToken)).ToDictionary(access => access.UserId);
        var done = new HashSet<Guid>();
        foreach (var access in accesses.Values.Where(access => access is { Key: not null, KeyRejected: false }))
            done.UnionWith((await ByKeyAsync(access, notices, cancellationToken)).Seen);
        var waiting = (await store.OnTheWayAsync(cancellationToken)).Where(parcel => !done.Contains(parcel.Id)).ToArray();
        await TrackAsync(waiting, accesses, notices, cancellationToken);
        await store.PruneAsync(clock.UtcNow - ParcelRules.Keep, cancellationToken);
        return Result.Success<IReadOnlyList<ParcelNotice>>(notices);
    }

    private async Task<bool> CheckMineAsync(ulong userId, ulong guildId, CancellationToken cancellationToken)
    {
        var access = await AccessAsync(userId, guildId, cancellationToken);
        bool answered = true;
        IReadOnlySet<Guid> done = new HashSet<Guid>();
        if (access is { Key: not null, KeyRejected: false })
            (answered, done) = await ByKeyAsync(access, null, cancellationToken);
        var waiting = (await store.ListAsync(userId, cancellationToken)).Where(parcel => parcel.State.Phase != ParcelPhase.Received && !done.Contains(parcel.Id)).ToArray();
        return await TrackAsync(waiting, new Dictionary<ulong, ParcelAccess> { [userId] = access }, null, cancellationToken) && answered;
    }

    /// <summary>Reads the parcels of one member's key. Messages go to <paramref name="notices"/>, if any are wanted.</summary>
    private async Task<(bool Answered, IReadOnlySet<Guid> Seen)> ByKeyAsync(ParcelAccess access, List<ParcelNotice>? notices, CancellationToken cancellationToken)
    {
        var none = new HashSet<Guid>();
        // A key that can't be decrypted any more is as good as a rejected one: the member has to add it again.
        string? key = secrets.Reveal(access.Key);
        var answer = key is null ? ParcelAnswer.Of(ParcelAnswerStatus.KeyRejected) : await tracker.IncomingAsync(key, cancellationToken);
        if (answer.Status == ParcelAnswerStatus.Failed)
            return (false, none);
        bool rejected = answer.Status == ParcelAnswerStatus.KeyRejected;
        await store.SaveKeyCheckAsync(access.UserId, access.Key!, rejected, clock.UtcNow, cancellationToken);
        if (!rejected)
            return (true, await TakeAsync(access, answer, notices, cancellationToken));
        if (access.Dm || access.Bell)
            notices?.Add(new ParcelNotice(access.UserId, access.GuildId, ParcelMessage.KeyStopped, null, access.Dm, access.Bell));
        return (true, none);
    }

    /// <summary>Saves what a key's answer says: changes of known parcels and new ones. Returns the parcels it covered.</summary>
    private async Task<IReadOnlySet<Guid>> TakeAsync(ParcelAccess access, ParcelAnswer answer, List<ParcelNotice>? notices, CancellationToken cancellationToken)
    {
        var known = (await store.ListAsync(access.UserId, cancellationToken)).ToDictionary(parcel => parcel.Number, StringComparer.Ordinal);
        var removed = await store.RemovedAsync(access.UserId, cancellationToken);
        int onTheWay = known.Values.Count(parcel => parcel.State.Phase != ParcelPhase.Received);
        var seen = new HashSet<Guid>();
        var now = clock.UtcNow;
        foreach (var (number, state) in answer.Parcels)
        {
            if (known.TryGetValue(number, out var parcel))
            {
                await SaveAsync(parcel, state, access, notices, cancellationToken);
                seen.Add(parcel.Id);
                continue;
            }
            // Parcels received before the key was added are no news.
            if (removed.Contains(number) || state.Phase == ParcelPhase.Received || onTheWay >= ParcelRules.MaxOnTheWay)
                continue;
            var found = new Parcel(Guid.NewGuid(), access.UserId, access.GuildId, number, null, null, true, now, now, now, state);
            if (!await store.AddAsync(found, cancellationToken))
                continue;
            onTheWay++;
            seen.Add(found.Id);
            Tell(found, ParcelMessage.Found, access, notices);
        }
        return seen;
    }

    /// <summary>Asks about the parcels by number, with the phone each has. False when Nova Poshta didn't answer.</summary>
    private async Task<bool> TrackAsync(IReadOnlyCollection<Parcel> parcels, IReadOnlyDictionary<ulong, ParcelAccess> accesses, List<ParcelNotice>? notices,
        CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var due = parcels.Where(parcel => parcel.State.Phase != ParcelPhase.NotFound || now - parcel.AddedAt < ParcelRules.WaitForLabel);
        // Two members may follow one number with different phones. Answers come by number, so they go in different questions.
        var rounds = due.GroupBy(parcel => parcel.Number, StringComparer.Ordinal).SelectMany(same => same.Select((parcel, round) => (parcel, round)))
            .GroupBy(item => item.round, item => item.parcel);
        foreach (var chunk in rounds.SelectMany(round => round.Chunk(IParcelTracker.MostAtOnce)))
        {
            var answer = await tracker.TrackAsync(chunk.Select(parcel => (parcel.Number,
                secrets.Reveal(parcel.Phone) ?? secrets.Reveal(accesses.GetValueOrDefault(parcel.UserId)?.Phone))).ToArray(), cancellationToken);
            if (answer.Status != ParcelAnswerStatus.Ok)
                return false;
            foreach (var parcel in chunk)
                if (answer.Parcels.TryGetValue(parcel.Number, out var state))
                    await SaveAsync(parcel, state, accesses.GetValueOrDefault(parcel.UserId) ?? ParcelAccess.Default(parcel.UserId, parcel.GuildId), notices, cancellationToken);
        }
        return true;
    }

    private async Task SaveAsync(Parcel parcel, ParcelState state, ParcelAccess access, List<ParcelNotice>? notices, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var merged = ParcelRules.Merge(parcel.State, state);
        // Nova Poshta sometimes forgets a parcel for a moment; that is no news and shouldn't hide where it was.
        if (merged.Phase == ParcelPhase.NotFound && parcel.State.Phase != ParcelPhase.NotFound)
            merged = parcel.State;
        var changed = parcel with { State = merged, CheckedAt = now, ChangedAt = merged.Phase == parcel.State.Phase ? parcel.ChangedAt : now };
        await store.SaveStateAsync(parcel.Id, merged, changed.ChangedAt, now, cancellationToken);
        if (ParcelRules.News(parcel.State.Phase, merged.Phase) is { } message)
            Tell(changed, message, access, notices);
    }

    private static void Tell(Parcel parcel, ParcelMessage message, ParcelAccess access, List<ParcelNotice>? notices)
    {
        if ((access.Dm || access.Bell) && access.News.Wants(message))
            notices?.Add(new ParcelNotice(parcel.UserId, parcel.GuildId, message, parcel, access.Dm, access.Bell));
    }

    private async Task<ParcelAccess> AccessAsync(ulong userId, ulong guildId, CancellationToken cancellationToken) =>
        await store.AccessAsync(userId, cancellationToken) ?? ParcelAccess.Default(userId, guildId);

    private async Task<bool> FullAsync(ulong userId, CancellationToken cancellationToken) =>
        (await store.ListAsync(userId, cancellationToken)).Count(parcel => parcel.State.Phase != ParcelPhase.Received) >= ParcelRules.MaxOnTheWay;

    private static Result Found(bool found) => found ? Result.Success() : Result.Failure(Gone);

    private static string? Label(string? text) => text?.Trim() is { Length: > 0 } label ? label[..Math.Min(label.Length, ParcelRules.MaxLabel)] : null;
}
