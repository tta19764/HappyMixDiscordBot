namespace HappyMix.Application.Abstractions.Media;

/// <summary>Something of a title that comes out: an episode, a season, or the title itself.</summary>
/// <param name="Season">Only of series.</param>
/// <param name="Episode">Null for a film, and for a season or an anime of which only the first day is known.</param>
/// <param name="Day">The day, when the catalog tells no time; else null.</param>
/// <param name="At">The moment, when the catalog tells it; else null.</param>
public sealed record MediaRelease(int? Season, int? Episode, DateOnly? Day, DateTimeOffset? At);

/// <summary>
/// When titles come out: series from TVmaze, anime from AniList, films from TMDB. The answers are kept, and a job renews
/// them, so showing them asks nobody. What a catalog doesn't tell is missing.
/// </summary>
public interface IReleaseDates
{
    /// <summary>What is kept about these titles; those nothing is known about are left out. Asks nobody.</summary>
    Task<IReadOnlyDictionary<MediaRef, IReadOnlyList<MediaRelease>>> KnownAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken);

    /// <summary>The numbers on MyAnimeList of those of the titles that are anime, as far as they are kept. Asks nobody.</summary>
    Task<IReadOnlyDictionary<MediaRef, int>> MalIdsAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken);

    /// <summary>Asks about those of the titles whose answer has become old. When a catalog doesn't answer, the older dates stay.</summary>
    Task RenewAsync(IReadOnlyCollection<MediaRef> titles, CancellationToken cancellationToken);

    /// <summary>Asks about a title that somebody has just added, without anyone waiting for it.</summary>
    void Learn(MediaRef title);
}
