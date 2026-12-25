namespace HappyMix.Application.Abstractions.Places;

public enum PlaceKind
{
    Cafe, Bakery, Restaurant, Steakhouse, Pizza, Burger, Sushi, FastFood,
    Bar, Pub, Beer, Cocktail, Wine, Hookah, NightClub,
    Fun, Cinema, Bowling, Karaoke, GameClub, QuestRoom, Amusement, Sport,
    Culture, Museum, Theatre, Concert,
    Nature, Park, Beach, Viewpoint, Camping,
    City, Landmark, Stay, Hotel, Apartment,
    Shop, Mall, Market,
    Other
}

/// <summary>A place on the server's map; everyone on the server sees it.</summary>
/// <param name="Price">From 1 (cheap) to 4 (very expensive), as Google Maps' dollar signs; null when nobody said.</param>
/// <param name="Link">The Google Maps link it was found by, which opens the place itself and not only its point.</param>
public sealed record Place(Guid Id, ulong GuildId, ulong AddedBy, string Name, PlaceKind Kind, int? Price, double Latitude, double Longitude, string? Link = null);

/// <summary>One time a member was at a place, with what they thought of it.</summary>
/// <param name="With">Members they said were there too, without those who removed themselves.</param>
public sealed record PlaceVisit(Guid Id, Guid PlaceId, ulong UserId, DateOnly Day, int Stars, string? Text, IReadOnlyList<ulong> With);

public interface IPlaceStore
{
    Task<IReadOnlyList<Place>> PlacesAsync(ulong guildId, CancellationToken cancellationToken = default);
    Task<Place?> FindPlaceAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);

    /// <summary>Adds a place, or changes the one with the same id.</summary>
    Task SavePlaceAsync(Place place, CancellationToken cancellationToken = default);

    /// <summary>Removes a place with all its visits.</summary>
    Task RemovePlaceAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);

    /// <summary>Visits of every place of the server, the latest first.</summary>
    Task<IReadOnlyList<PlaceVisit>> VisitsAsync(ulong guildId, CancellationToken cancellationToken = default);
    Task<PlaceVisit?> FindVisitAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);

    /// <summary>Adds a visit, or changes the one with the same id. Members who removed themselves from it stay removed.</summary>
    Task SaveVisitAsync(PlaceVisit visit, CancellationToken cancellationToken = default);
    Task RemoveVisitAsync(Guid id, CancellationToken cancellationToken = default);

    /// <summary>A member says they weren't there; nobody can put them back on that visit.</summary>
    Task LeaveVisitAsync(Guid id, ulong userId, CancellationToken cancellationToken = default);
}

/// <summary>Something found for a link or a text.</summary>
/// <param name="Address">Where it is, in words; null when only the point is known.</param>
/// <param name="Link">The Google Maps link it was found by.</param>
public sealed record FoundPlace(string? Name, string? Address, double Latitude, double Longitude, string? Link = null);

/// <summary>Finds places on the map by a Google Maps link, coordinates, a name or an address.</summary>
public interface IPlaceFinder
{
    /// <returns>Null when the service that knows didn't answer.</returns>
    Task<IReadOnlyList<FoundPlace>?> FindAsync(string text, string language, CancellationToken cancellationToken = default);
}
