using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Anime;
using MediatR;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="At">When it airs; subtitles come out later on some sites.</param>
public sealed record AnimeNextEpisode(int Number, DateTimeOffset At);

/// <param name="Id">The anime on AniList, also the external id for a watchlist.</param>
/// <param name="OtherTitle">The Japanese title in Latin letters, when it differs.</param>
/// <param name="Out">Episodes that have aired; null when it isn't known.</param>
/// <param name="Total">Episodes there will be; null when it isn't known.</param>
/// <param name="Minutes">An episode's length.</param>
/// <param name="Starts">The first day in Japan. The month or day is null while it isn't known.</param>
/// <param name="Rating">Out of 10.</param>
/// <param name="TitleUk">In Ukrainian, from Hikka; null while nobody has translated it.</param>
/// <param name="TitleRu">In Russian, from Shikimori; null while nobody has translated it.</param>
/// <param name="Country">Where it was made: JP, CN, KR or TW.</param>
public sealed record AnimeCard(string Id, string Title, string? OtherTitle, string? Url, string? ImageUrl, AnimeFormat Format, AnimeState State, int? Out, int? Total, int? Minutes,
    AnimeNextEpisode? Next, AnimeDay? Starts, IReadOnlyList<string> Genres, double? Rating,
    string? TitleUk, string? TitleRu, string? Country);

/// <summary>A season's anime, the most popular first.</summary>
/// <param name="Episodes">What airs from a day ago to more than a week ahead; empty for the next season.</param>
/// <param name="AskedAt">When AniList said so; null when it never answered.</param>
/// <param name="Failed">AniList doesn't answer: the titles are older, or missing when <paramref name="AskedAt"/> is null.</param>
public sealed record AnimeSeasonPage(SeasonName Season, int Year, IReadOnlyList<AnimeCard> Titles, IReadOnlyList<AnimeEpisode> Episodes, DateTimeOffset? AskedAt, bool Failed);

/// <summary>All announced anime that hasn't started, the most popular first; <paramref name="AskedAt"/> and <paramref name="Failed"/> are as for a season.</summary>
public sealed record AnimeAnnouncedPage(IReadOnlyList<AnimeCard> Titles, DateTimeOffset? AskedAt, bool Failed);

/// <summary>Anime by seasons, from AniList.</summary>
[Route("api/v1/servers/{guildId}/anime")]
[ServerMember]
public sealed class AnimeController(ISender sender) : ApiController
{
    /// <summary>What airs now: this season's and older ones that go on.</summary>
    [HttpGet("now", Name = "getAnimeNow")]
    public async Task<ActionResult<AnimeSeasonPage>> Now(ulong guildId, CancellationToken cancellationToken) =>
        Page((await sender.Send(new GetAnimeNowQuery(), cancellationToken)).Value);

    [HttpGet("next", Name = "getAnimeNext")]
    public async Task<ActionResult<AnimeSeasonPage>> Next(ulong guildId, CancellationToken cancellationToken) =>
        Page((await sender.Send(new GetAnimeNextQuery(), cancellationToken)).Value);

    /// <summary>Everything that is announced, with a date or without; renewed every day.</summary>
    [HttpGet("announced", Name = "getAnimeAnnounced")]
    public async Task<ActionResult<AnimeAnnouncedPage>> Announced(ulong guildId, CancellationToken cancellationToken)
    {
        var page = (await sender.Send(new GetAnimeAnnouncedQuery(), cancellationToken)).Value;
        return new AnimeAnnouncedPage(Cards(page.Titles), page.AskedAt, page.Failed);
    }

    /// <summary>One's own watchlist first, then those of one's groups, with the anime on them.</summary>
    [HttpGet("watchlists", Name = "getAnimeWatchlists")]
    public async Task<ActionResult<IReadOnlyList<AnimeWatchlist>>> Watchlists(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetAnimeWatchlistsQuery(Member.Actor), cancellationToken));

    private static AnimeSeasonPage Page(AnimePage page) => new(page.Season.Name, page.Season.Year, Cards(page.Titles), page.Episodes, page.AskedAt, page.Failed);

    private static AnimeCard[] Cards(IReadOnlyList<AnimeNow> titles) => titles.Select(item =>
    {
        var title = item.Title;
        return new AnimeCard(title.Id, title.Title, title.OtherTitle, title.Url, title.ImageUrl, title.Format, item.State, item.Out, title.Episodes, title.Minutes,
            item.Next is { } next ? new AnimeNextEpisode(next.Number, next.At) : null, title.Starts, title.Genres, title.Rating, title.Names?.Ukrainian, title.Names?.Russian, title.Country);
    }).ToArray();
}
