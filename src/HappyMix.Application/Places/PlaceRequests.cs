using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Places;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Places;

/// <summary>A place with the visits to it, the latest first.</summary>
public sealed record VisitedPlace(Place Place, IReadOnlyList<PlaceVisit> Visits);

/// <summary>What someone says about a place.</summary>
public sealed record PlaceDetails(string? Name, PlaceKind Kind, int? Price, double Latitude, double Longitude, string? Link = null);

/// <summary>What someone says about a visit.</summary>
public sealed record VisitDetails(DateOnly Day, int Stars, string? Text, IReadOnlyList<ulong> With);

public sealed record GetPlacesQuery(ulong GuildId) : IQuery<IReadOnlyList<VisitedPlace>>;

/// <summary>Looks for a place by a Google Maps link, coordinates, a name or an address.</summary>
public sealed record FindPlacesQuery(string Text, string Language) : IQuery<IReadOnlyList<FoundPlace>>;

/// <summary>Adds a place together with one's own visit; the answer is the place's id.</summary>
public sealed record AddPlaceCommand(ulong GuildId, ulong UserId, PlaceDetails Place, VisitDetails Visit, DateOnly Today) : ICommand<Guid>;

/// <param name="Administrator">May change what others added.</param>
public sealed record ChangePlaceCommand(ulong GuildId, ulong UserId, bool Administrator, Guid Id, PlaceDetails Place) : ICommand;

/// <summary>Removes a place. Only an administrator removes one that others have visited too.</summary>
public sealed record RemovePlaceCommand(ulong GuildId, ulong UserId, bool Administrator, Guid Id) : ICommand;

public sealed record AddVisitCommand(ulong GuildId, ulong UserId, Guid PlaceId, VisitDetails Visit, DateOnly Today) : ICommand;

public sealed record ChangeVisitCommand(ulong GuildId, ulong UserId, Guid Id, VisitDetails Visit, DateOnly Today) : ICommand;

/// <param name="Administrator">May remove other members' visits.</param>
public sealed record RemoveVisitCommand(ulong GuildId, ulong UserId, bool Administrator, Guid Id) : ICommand;

/// <summary>Takes oneself off someone else's visit.</summary>
public sealed record LeaveVisitCommand(ulong GuildId, ulong UserId, Guid Id) : ICommand;

internal sealed class PlaceHandlers(IPlaceStore store, IPlaceFinder finder) :
    IQueryHandler<GetPlacesQuery, IReadOnlyList<VisitedPlace>>, IQueryHandler<FindPlacesQuery, IReadOnlyList<FoundPlace>>,
    ICommandHandler<AddPlaceCommand, Guid>, ICommandHandler<ChangePlaceCommand>, ICommandHandler<RemovePlaceCommand>,
    ICommandHandler<AddVisitCommand>, ICommandHandler<ChangeVisitCommand>, ICommandHandler<RemoveVisitCommand>, ICommandHandler<LeaveVisitCommand>
{
    private const int MostPlaces = 1000, MostVisits = 200, MostWith = 20;
    private static readonly ErrorDescriptor NoName = new("Places.Name", "Places_NoName");
    private static readonly ErrorDescriptor BadPoint = new("Places.Point", "Places_BadPoint");
    private static readonly ErrorDescriptor BadVisit = new("Places.Visit", "Places_BadVisit");
    private static readonly ErrorDescriptor TooMany = new("Places.TooMany", "Places_TooMany");
    private static readonly ErrorDescriptor Gone = new("Places.Gone", "Places_Gone");
    private static readonly ErrorDescriptor NotYours = new("Places.NotYours", "Places_NotYours");
    private static readonly ErrorDescriptor OthersBeen = new("Places.OthersBeen", "Places_OthersBeen");
    private static readonly ErrorDescriptor NoAnswer = new("Places.NoAnswer", "Places_NoAnswer");

    public async Task<Result<IReadOnlyList<VisitedPlace>>> Handle(GetPlacesQuery query, CancellationToken cancellationToken)
    {
        var visits = (await store.VisitsAsync(query.GuildId, cancellationToken)).ToLookup(visit => visit.PlaceId);
        return (await store.PlacesAsync(query.GuildId, cancellationToken)).Select(place => new VisitedPlace(place, visits[place.Id].ToArray())).ToArray();
    }

    public async Task<Result<IReadOnlyList<FoundPlace>>> Handle(FindPlacesQuery query, CancellationToken cancellationToken) =>
        await finder.FindAsync(query.Text.Trim(), query.Language, cancellationToken) is { } found
            ? Result.Success(found)
            : Result.Failure<IReadOnlyList<FoundPlace>>(NoAnswer);

    public async Task<Result<Guid>> Handle(AddPlaceCommand command, CancellationToken cancellationToken)
    {
        if ((Wrong(command.Place) ?? Wrong(command.Visit, command.Today)) is { } wrong)
            return Result.Failure<Guid>(wrong);
        if ((await store.PlacesAsync(command.GuildId, cancellationToken)).Count >= MostPlaces)
            return Result.Failure<Guid>(TooMany);
        var place = Filled(Guid.NewGuid(), command.GuildId, command.UserId, command.Place);
        await store.SavePlaceAsync(place, cancellationToken);
        await store.SaveVisitAsync(Filled(Guid.NewGuid(), place.Id, command.UserId, command.Visit), cancellationToken);
        return Result.Success(place.Id);
    }

    public async Task<Result> Handle(ChangePlaceCommand command, CancellationToken cancellationToken)
    {
        if (Wrong(command.Place) is { } wrong)
            return Result.Failure(wrong);
        if (await store.FindPlaceAsync(command.GuildId, command.Id, cancellationToken) is not { } old)
            return Result.Failure(Gone);
        if (!command.Administrator && old.AddedBy != command.UserId)
            return Result.Failure(NotYours);
        await store.SavePlaceAsync(Filled(old.Id, old.GuildId, old.AddedBy, command.Place), cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(RemovePlaceCommand command, CancellationToken cancellationToken)
    {
        if (await store.FindPlaceAsync(command.GuildId, command.Id, cancellationToken) is not { } old)
            return Result.Failure(Gone);
        if (!command.Administrator)
        {
            if (old.AddedBy != command.UserId)
                return Result.Failure(NotYours);
            if ((await store.VisitsAsync(command.GuildId, cancellationToken)).Any(visit => visit.PlaceId == old.Id && visit.UserId != command.UserId))
                return Result.Failure(OthersBeen);
        }
        await store.RemovePlaceAsync(command.GuildId, command.Id, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(AddVisitCommand command, CancellationToken cancellationToken)
    {
        if (Wrong(command.Visit, command.Today) is { } wrong)
            return Result.Failure(wrong);
        if (await store.FindPlaceAsync(command.GuildId, command.PlaceId, cancellationToken) is null)
            return Result.Failure(Gone);
        if ((await store.VisitsAsync(command.GuildId, cancellationToken)).Count(visit => visit.PlaceId == command.PlaceId) >= MostVisits)
            return Result.Failure(TooMany);
        await store.SaveVisitAsync(Filled(Guid.NewGuid(), command.PlaceId, command.UserId, command.Visit), cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(ChangeVisitCommand command, CancellationToken cancellationToken)
    {
        if (Wrong(command.Visit, command.Today) is { } wrong)
            return Result.Failure(wrong);
        if (await store.FindVisitAsync(command.GuildId, command.Id, cancellationToken) is not { } old)
            return Result.Failure(Gone);
        if (old.UserId != command.UserId)
            return Result.Failure(NotYours);
        await store.SaveVisitAsync(Filled(old.Id, old.PlaceId, old.UserId, command.Visit), cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(RemoveVisitCommand command, CancellationToken cancellationToken)
    {
        if (await store.FindVisitAsync(command.GuildId, command.Id, cancellationToken) is not { } old)
            return Result.Failure(Gone);
        if (!command.Administrator && old.UserId != command.UserId)
            return Result.Failure(NotYours);
        await store.RemoveVisitAsync(old.Id, cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(LeaveVisitCommand command, CancellationToken cancellationToken)
    {
        if (await store.FindVisitAsync(command.GuildId, command.Id, cancellationToken) is not { } old || !old.With.Contains(command.UserId))
            return Result.Failure(Gone);
        await store.LeaveVisitAsync(old.Id, command.UserId, cancellationToken);
        return Result.Success();
    }

    // The map ends at 85 degrees: there is nothing to show nearer to the poles.
    private static ErrorDescriptor? Wrong(PlaceDetails place) =>
        string.IsNullOrWhiteSpace(place.Name) ? NoName
        : place.Latitude is not (>= -85 and <= 85) || place.Longitude is not (>= -180 and <= 180) ? BadPoint
        : !Enum.IsDefined(place.Kind) || place.Price is < 1 or > 4 ? BadVisit
        : null;

    // A day ahead of the server's: it may be tomorrow already where the member is.
    private static ErrorDescriptor? Wrong(VisitDetails visit, DateOnly today) =>
        visit.Stars is < 1 or > 5 || visit.Day > today.AddDays(1) || visit.Day.Year < 1950 || visit.With.Count > MostWith ? BadVisit : null;

    private static Place Filled(Guid id, ulong guildId, ulong addedBy, PlaceDetails place) =>
        new(id, guildId, addedBy, place.Name!.Trim(), place.Kind, place.Price, place.Latitude, place.Longitude, GoogleMapsLink.Checked(place.Link));

    private static PlaceVisit Filled(Guid id, Guid placeId, ulong userId, VisitDetails visit) =>
        new(id, placeId, userId, visit.Day, visit.Stars, string.IsNullOrWhiteSpace(visit.Text) ? null : visit.Text.Trim(),
            visit.With.Where(member => member != userId).Distinct().ToArray());
}
