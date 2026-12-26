using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Guilds;
using HappyMix.Application.Watch;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Calendar;

/// <param name="Name">Null for one's own list.</param>
public sealed record ReleaseList(Guid GroupId, string? Name);

/// <summary>What of one title comes out on one day.</summary>
/// <param name="Item">The title, from the first of <paramref name="Lists"/>.</param>
/// <param name="At">The moment; null when only the day is known.</param>
/// <param name="First">The first episode of that day; null for a film, and when only the start of a season or an anime is known.</param>
/// <param name="Last">The last one; the same as <paramref name="First"/> for a single episode.</param>
/// <param name="Names">An anime's titles in other languages.</param>
public sealed record WatchedRelease(WatchItem Item, DateOnly Date, DateTimeOffset? At, int? Season, int? First, int? Last, IReadOnlyList<ReleaseList> Lists,
    AnimeNames? Names = null);

/// <summary>
/// What comes out from the reader's own watchlist and the lists of groups they are in. Nobody else's: there is no way to
/// ask for another person's, and rights to moderate groups change nothing here.
/// </summary>
/// <param name="Zone">Whose days are meant.</param>
public sealed record GetWatchedReleasesQuery(ulong GuildId, ulong UserId, DateOnly From, DateOnly To, TimeZoneInfo Zone) : IQuery<IReadOnlyList<WatchedRelease>>;

/// <summary>Asks the catalogs when the titles on watchlists come out, those they haven't been asked about lately.</summary>
public sealed record RenewReleaseDatesCommand : ICommand;

internal sealed class ReleaseHandlers(IWatchStore watch, IGuildGroupStore groups, IAccountLinkStore links, IReleaseDates dates, IAnimeNames names)
    : IQueryHandler<GetWatchedReleasesQuery, IReadOnlyList<WatchedRelease>>, ICommandHandler<RenewReleaseDatesCommand>
{
    public async Task<Result<IReadOnlyList<WatchedRelease>>> Handle(GetWatchedReleasesQuery query, CancellationToken cancellationToken)
    {
        var titles = new Dictionary<MediaRef, (WatchItem Item, List<ReleaseList> Lists)>();
        var own = PersonalWatchlist.IdFor(query.UserId);
        Add(new ReleaseList(own, null), await watch.ListAsync(0, own));
        var linked = await links.LoadAsync(query.GuildId);
        foreach (var group in (await groups.ListAsync(query.GuildId)).Where(group => linked.Includes(group.Members, query.UserId)).OrderBy(group => group.Name, StringComparer.CurrentCultureIgnoreCase))
            Add(new ReleaseList(group.Id, group.Name), await watch.ListAsync(query.GuildId, group.Id));

        var known = await dates.KnownAsync(titles.Keys, cancellationToken);
        var shown = titles.Where(title => known.ContainsKey(title.Key))
            .Select(title => (title.Key, title.Value.Item, title.Value.Lists, Days: Days(known[title.Key], query.Zone).Where(day => day.Date >= query.From && day.Date <= query.To).ToArray()))
            .Where(title => title.Days.Length > 0).ToArray();
        var ids = await dates.MalIdsAsync(shown.Select(title => title.Key).ToArray(), cancellationToken);
        // The job has asked for them already; only a title that was added since may be asked about here.
        var named = await names.GetAsync(ids.Values.ToArray(), cancellationToken);
        return shown.SelectMany(title => title.Days.Select(day => new WatchedRelease(title.Item, day.Date, day.At, day.Season, day.First, day.Last, title.Lists,
                ids.TryGetValue(title.Key, out int id) ? named.GetValueOrDefault(id) : null)))
            // Those without a time come last in their day.
            .OrderBy(item => item.Date).ThenBy(item => item.At ?? DateTimeOffset.MaxValue).ThenBy(item => item.Item.Title, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(item => item.Season).ThenBy(item => item.First).ToArray();

        void Add(ReleaseList list, IEnumerable<WatchItem> items)
        {
            foreach (var item in items.Where(item => item is { Source: not null, ExternalId: not null } && item.Status != WatchStatus.Dropped))
                if (titles.TryGetValue(new MediaRef(item.Source!, item.ExternalId!), out var there))
                    there.Lists.Add(list);
                else
                    titles[new MediaRef(item.Source!, item.ExternalId!)] = (item, [list]);
        }
    }

    public async Task<Result> Handle(RenewReleaseDatesCommand command, CancellationToken cancellationToken)
    {
        var titles = await watch.ListCatalogedAsync(cancellationToken);
        await dates.RenewAsync(titles, cancellationToken);
        await names.GetAsync((await dates.MalIdsAsync(titles, cancellationToken)).Values.ToArray(), cancellationToken);
        return Result.Success();
    }

    private sealed record Day(DateOnly Date, DateTimeOffset? At, int? Season, int? First, int? Last);

    /// <summary>Episodes that come out on the same day and follow each other are one.</summary>
    private static IEnumerable<Day> Days(IReadOnlyList<MediaRelease> releases, TimeZoneInfo zone)
    {
        var dated = releases.Select(item => (Date: item.At is { } at ? DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, zone).DateTime) : item.Day, Release: item))
            .Where(item => item.Date is not null).DistinctBy(item => (item.Release.Season, item.Release.Episode, item.Date));
        foreach (var day in dated.GroupBy(item => (item.Date, item.Release.Season)))
            foreach (var run in day.OrderBy(item => item.Release.Episode).Select((item, index) => (item.Release, Run: item.Release.Episode - index)).GroupBy(item => item.Run))
                yield return new Day(day.Key.Date!.Value, run.Min(item => item.Release.At), day.Key.Season, run.Min(item => item.Release.Episode), run.Max(item => item.Release.Episode));
    }
}
