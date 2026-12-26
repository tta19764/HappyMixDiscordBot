namespace HappyMix.Application.Abstractions.Media;

/// <summary>A quarter of the year in which new anime starts: winter is January to March.</summary>
public enum SeasonName { Winter, Spring, Summer, Autumn }

public sealed record AnimeSeason(SeasonName Name, int Year);

public enum AnimeState { Coming, Airing, Paused, Finished }

/// <summary><see cref="Series"/> is one of usual length, on television or online; <see cref="Special"/> also covers what the catalog doesn't name.</summary>
public enum AnimeFormat { Series, ShortSeries, Film, Special }

/// <summary>The first day, as the catalog tells it: often only a month, or only a year.</summary>
public sealed record AnimeDay(int Year, int? Month, int? Day);

/// <summary>An anime in its catalog (AniList).</summary>
/// <param name="OtherTitle">The Japanese title in Latin letters, when <paramref name="Title"/> is another one.</param>
/// <param name="Episodes">How many there will be; null when nobody has said.</param>
/// <param name="Next">The next episode, and when it airs, as of the time the catalog was asked.</param>
/// <param name="MalId">Its number on MyAnimeList, by which other sites know it.</param>
/// <param name="Country">Where it was made: JP, CN, KR or TW.</param>
/// <param name="Names">Its titles in other languages, put in when somebody looks; the catalog has none.</param>
public sealed record AnimeTitle(string Id, string Title, string? OtherTitle, string? Url, string? ImageUrl, AnimeFormat Format, AnimeState State, int? Episodes, int? Minutes,
    AnimeDay? Starts, int? Next, DateTimeOffset? NextAt, IReadOnlyList<string> Genres, double? Rating, int Popularity,
    int? MalId = null, string? Country = null, AnimeNames? Names = null);

public sealed record AnimeEpisode(string AnimeId, int Number, DateTimeOffset At);

/// <param name="Episodes">What airs from a day ago to nine days ahead; empty for a season and for the announced ones.</param>
public sealed record AnimeList(IReadOnlyList<AnimeTitle> Titles, IReadOnlyList<AnimeEpisode> Episodes);

/// <param name="List">Null when the catalog has never answered.</param>
/// <param name="Failed">The catalog didn't answer the last time; <paramref name="List"/> is what it said before.</param>
public sealed record AnimeSnapshot(AnimeList? List, DateTimeOffset? AskedAt, bool Failed);

/// <summary>What AniList says about whole seasons, without adult titles. It is kept, so that opening a page rarely asks.</summary>
public interface IAnimeSeasons
{
    /// <summary>Everything that starts in the season.</summary>
    Task<AnimeSnapshot> SeasonAsync(AnimeSeason season, CancellationToken cancellationToken);

    /// <summary>What airs now, whenever it started, and the episodes of these days.</summary>
    Task<AnimeSnapshot> AiringAsync(CancellationToken cancellationToken);

    /// <summary>Everything that is announced and hasn't started, for any season or none. A daily job renews it.</summary>
    Task<AnimeSnapshot> AnnouncedAsync(CancellationToken cancellationToken);

    /// <summary>Asks for the announced ones anew, unless that was done within the hour, and waits for the answer.</summary>
    Task<AnimeSnapshot> RenewAnnouncedAsync(CancellationToken cancellationToken);

    /// <summary>A title of an answer that is at hand, by its AniList id; asks nobody.</summary>
    AnimeTitle? Find(string id);
}
