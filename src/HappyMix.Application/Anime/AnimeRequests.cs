using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Guilds;
using HappyMix.Application.Watch;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Anime;

/// <param name="AskedAt">When the catalog said so; null when it never answered.</param>
/// <param name="Failed">The catalog doesn't answer now.</param>
public sealed record AnimePage(AnimeSeason Season, IReadOnlyList<AnimeNow> Titles, IReadOnlyList<AnimeEpisode> Episodes, DateTimeOffset? AskedAt, bool Failed);

/// <summary>This season's anime and older ones that still air, with the episodes of these days.</summary>
public sealed record GetAnimeNowQuery : IQuery<AnimePage>;

/// <summary>What starts in the season after this one.</summary>
public sealed record GetAnimeNextQuery : IQuery<AnimePage>;

/// <summary>All that is announced, whenever it comes. <paramref name="AskedAt"/> and <paramref name="Failed"/> are as in <see cref="AnimePage"/>.</summary>
public sealed record AnimeAnnounced(IReadOnlyList<AnimeNow> Titles, DateTimeOffset? AskedAt, bool Failed);

public sealed record GetAnimeAnnouncedQuery : IQuery<AnimeAnnounced>;

/// <param name="Name">Null for one's own list.</param>
/// <param name="Titles">AniList's ids of the anime on it.</param>
public sealed record AnimeWatchlist(Guid GroupId, string? Name, bool CanAdd, IReadOnlyList<string> Titles);

/// <summary>One's own watchlist and those of the groups one may see, with the anime on them.</summary>
public sealed record GetAnimeWatchlistsQuery(GroupActor Actor) : IQuery<IReadOnlyList<AnimeWatchlist>>;

internal sealed class AnimeHandlers(IAnimeSeasons seasons, IAnimeNames names, IWatchStore watch, IGuildGroupStore groups, IAccountLinkStore links, IClock clock)
    : IQueryHandler<GetAnimeNowQuery, AnimePage>, IQueryHandler<GetAnimeNextQuery, AnimePage>, IQueryHandler<GetAnimeAnnouncedQuery, AnimeAnnounced>,
        IQueryHandler<GetAnimeWatchlistsQuery, IReadOnlyList<AnimeWatchlist>>
{
    public async Task<Result<AnimePage>> Handle(GetAnimeNowQuery query, CancellationToken cancellationToken)
    {
        var season = AnimeRules.SeasonOf(clock.UtcNow);
        var (started, airing) = (seasons.SeasonAsync(season, cancellationToken), seasons.AiringAsync(cancellationToken));
        await Task.WhenAll(started, airing);
        var (own, all) = (await started, await airing);
        // One half without the other would look like the whole season.
        if (own.List is null || all.List is null)
            return new AnimePage(season, [], [], null, true);
        var episodes = all.List.Episodes;
        return new AnimePage(season, await NamedAsync(AnimeRules.At(clock.UtcNow, AnimeRules.Merge(own, all), episodes), cancellationToken), episodes, own.AskedAt < all.AskedAt ? own.AskedAt : all.AskedAt, own.Failed || all.Failed);
    }

    public async Task<Result<AnimePage>> Handle(GetAnimeNextQuery query, CancellationToken cancellationToken)
    {
        var season = AnimeRules.After(AnimeRules.SeasonOf(clock.UtcNow));
        var answer = await seasons.SeasonAsync(season, cancellationToken);
        return new AnimePage(season, await NamedAsync(AnimeRules.At(clock.UtcNow, AnimeRules.Merge(answer), []), cancellationToken), [], answer.AskedAt, answer.Failed);
    }

    public async Task<Result<AnimeAnnounced>> Handle(GetAnimeAnnouncedQuery query, CancellationToken cancellationToken)
    {
        var answer = await seasons.AnnouncedAsync(cancellationToken);
        // The answer can be a day old: what has begun since isn't only announced any more.
        var titles = AnimeRules.At(clock.UtcNow, AnimeRules.Merge(answer), []).Where(title => title.State == AnimeState.Coming).ToArray();
        return new AnimeAnnounced(await NamedAsync(titles, cancellationToken), answer.AskedAt, answer.Failed);
    }

    public async Task<Result<IReadOnlyList<AnimeWatchlist>>> Handle(GetAnimeWatchlistsQuery query, CancellationToken cancellationToken)
    {
        var actor = query.Actor;
        var linked = await links.LoadAsync(actor.GuildId);
        var own = PersonalWatchlist.IdFor(actor.UserId);
        var lists = new List<AnimeWatchlist> { new(own, null, true, await TitlesAsync(0, own)) };
        foreach (var group in (await groups.ListAsync(actor.GuildId)).OrderBy(group => group.Name, StringComparer.CurrentCultureIgnoreCase))
        {
            bool manages = actor.CanModerate || linked.Same(group.OrganizerId, actor.UserId);
            if (manages || linked.Includes(group.Members, actor.UserId))
                lists.Add(new(group.Id, group.Name, manages, await TitlesAsync(actor.GuildId, group.Id)));
        }
        return lists;
    }

    /// <summary>With the Ukrainian and Russian titles that are known.</summary>
    private async Task<IReadOnlyList<AnimeNow>> NamedAsync(IReadOnlyList<AnimeNow> titles, CancellationToken cancellationToken)
    {
        var known = await names.GetAsync(titles.Select(item => item.Title.MalId).OfType<int>().ToArray(), cancellationToken);
        return titles.Select(item => item.Title.MalId is { } id && known.TryGetValue(id, out var found) ? item with { Title = item.Title with { Names = found } } : item).ToArray();
    }

    private async Task<string[]> TitlesAsync(ulong guild, Guid list) =>
        (await watch.ListAsync(guild, list)).Where(item => item.Source == "anilist").Select(item => item.ExternalId).OfType<string>().ToArray();
}
