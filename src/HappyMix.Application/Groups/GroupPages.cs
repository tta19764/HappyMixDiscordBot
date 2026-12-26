using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Live;
using HappyMix.Application.Plan;
using HappyMix.Application.Players;
using HappyMix.Application.Polls;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Groups;

/// <summary>A group in the list. Members, games, the next event and who is playing are there only for people who may see the roster.</summary>
/// <param name="Asking">People waiting for an answer to join, for whoever manages the group.</param>
public sealed record GroupCard(Guid Id, string Name, string? Description, bool Open, GroupRelation Relation, bool CanManage, ulong OrganizerId,
    int MemberCount, IReadOnlyList<ulong> Members, DateTimeOffset? ImageAt, DateTimeOffset? BackgroundAt, IReadOnlyList<string> Tags, IReadOnlyList<string> Games,
    string? EventTitle, DateTimeOffset? EventStart, int Playing, int Asking);

/// <param name="CanModerate">The member manages every group of the server.</param>
public sealed record GroupList(IReadOnlyList<GroupCard> Groups, bool CanCreate, bool CanModerate);

/// <summary>Every group the member may see. <paramref name="Roles"/> decide whether they may start one.</summary>
public sealed record GetGroupCardsQuery(GroupActor Actor, IReadOnlyCollection<ulong> Roles) : IQuery<GroupList>;

/// <summary>A group's game with what its members said about it.</summary>
public sealed record GroupPageGame(Guid Id, string Name, string? Provider, string? ExternalId, string? Url, string? ImageUrl,
    IReadOnlyList<ulong> Want, IReadOnlyList<ulong> Can, IReadOnlyList<ulong> Wont);

public sealed record GroupPageSuggestion(Guid Id, string Name, ulong SuggestedBy, DateTimeOffset At);

/// <summary>A game at least two members want that the group doesn't have.</summary>
public sealed record GroupWantedGame(string Name, string? Provider, string? ExternalId, IReadOnlyList<ulong> Want);

/// <summary>One stretch of playing; <paramref name="Until"/> is null while they still play.</summary>
public sealed record GroupPlay(ulong UserId, string Game, DateTimeOffset Since, DateTimeOffset? Until, string? ImageUrl);

/// <summary>What the member shares with this group and hears from it.</summary>
/// <param name="Playing">The group sees what they play.</param>
/// <param name="Stats">Their game stats are shown; one choice for all their groups.</param>
public sealed record GroupSharing(bool Playing, bool Stats);

/// <param name="LinkedAccounts">Other Discord accounts of a member, by member.</param>
/// <param name="StatsGames">Games with a Stats page.</param>
public sealed record GroupPage(Guid Id, string Name, string? Description, bool Open, GroupRelation Relation, bool CanManage, bool CanLeave,
    bool CanSeeMembers, ulong OrganizerId, int MemberCount, DateTimeOffset? ImageAt, DateTimeOffset? BackgroundAt, IReadOnlyList<string> Tags, IReadOnlyList<ulong> Members,
    IReadOnlyList<ulong> Invited, IReadOnlyList<ulong> Asking, IReadOnlyDictionary<ulong, ulong[]> LinkedAccounts, IReadOnlyList<GroupPageGame> Games,
    IReadOnlyList<GroupPageSuggestion> Suggestions, IReadOnlyList<GroupWantedGame> Wanted, IReadOnlyList<GroupPlay> Playing,
    IReadOnlyList<GroupPlay> Recent, GroupSharing? Sharing, IReadOnlyList<Abstractions.Stats.StatsGame> StatsGames, bool HasWatchlist);

public sealed record GetGroupPageQuery(GroupActor Actor, Guid GroupId) : IQuery<GroupPage>;

/// <summary>A member's hours on one day, in minutes after midnight.</summary>
/// <param name="Spans">Free and maybe-free hours; empty when they filled nothing in.</param>
public sealed record GroupDayHours(ulong UserId, IReadOnlyList<HourSpan> Spans);

/// <param name="FreeByHour">Members free for the whole hour or part of it, for hours 0 to 23.</param>
public sealed record GroupDay(DateOnly Date, IReadOnlyList<GroupDayHours> People, IReadOnlyList<int> FreeByHour);

/// <summary>A stretch when the most members are free at once.</summary>
public sealed record GroupBestTime(DateOnly Date, int FromHour, int ToHour, int Free);

/// <param name="Events">Coming events of the group, each with its next date.</param>
public sealed record GroupWeek(string TimeZone, DateOnly Today, IReadOnlyList<GroupDay> Days, IReadOnlyList<GroupBestTime> Best,
    IReadOnlyList<PlanEventDetails> Events);

public sealed record GetGroupWeekQuery(GroupActor Actor, Guid GroupId, string DefaultTimeZone) : IQuery<GroupWeek>;

public static class GroupWeeks
{
    public const int BestTimes = 3;

    /// <summary>
    /// The best stretch of each day: the longest run of hours with that day's highest count, at least two hours and two
    /// people, at most four hours (an evening, not a whole Sunday). Most people first, then the longest, then the soonest.
    /// </summary>
    public static IReadOnlyList<GroupBestTime> Best(IEnumerable<GroupDay> days)
    {
        var found = new List<GroupBestTime>();
        foreach (var day in days)
        {
            int most = day.FreeByHour.DefaultIfEmpty().Max();
            if (most < 2)
                continue;
            (int From, int To) best = (0, 0);
            for (int from = 0; from < day.FreeByHour.Count; from++)
            {
                int to = from;
                while (to < day.FreeByHour.Count && day.FreeByHour[to] == most)
                    to++;
                // A later run of the same length wins: evenings suit games better than mornings.
                if (to > from && to - from >= best.To - best.From)
                    best = (from, to);
                from = Math.Max(from, to);
            }
            if (best.To - best.From >= 2)
                found.Add(new GroupBestTime(day.Date, Math.Max(best.From, best.To - 4), best.To, most));
        }
        return found.OrderByDescending(item => item.Free).ThenByDescending(item => item.ToHour - item.FromHour).ThenBy(item => item.Date).Take(BestTimes).ToArray();
    }
}

internal sealed class GroupPageHandlers(ISender sender, IGroupImageStore images, IEventStore events, IMediaCatalog catalog, GameArtwork artwork, IClock clock)
    : IQueryHandler<GetGroupCardsQuery, GroupList>, IQueryHandler<GetGroupPageQuery, GroupPage>, IQueryHandler<GetGroupWeekQuery, GroupWeek>
{
    private const int PageSize = 50, MaxEvents = 8, MaxRecent = 8;

    public async Task<Result<GroupList>> Handle(GetGroupCardsQuery query, CancellationToken cancellationToken)
    {
        var actor = query.Actor;
        var found = new List<GroupSummary>();
        for (int page = 1, pages = 1; page <= pages; page++)
        {
            var directory = (await sender.Send(new GetGroupDirectoryQuery(actor, GroupDirectoryFilter.All, null, page, PageSize), cancellationToken)).Value;
            found.AddRange(directory.Items);
            pages = directory.PageCount;
        }
        var stamps = await images.StampsAsync(actor.GuildId, cancellationToken: cancellationToken);
        var backgrounds = await images.StampsAsync(actor.GuildId, GroupPicture.Background, cancellationToken);
        var tags = (await sender.Send(new GetGroupTagsQuery(actor.GuildId), cancellationToken)).Value;
        var now = clock.UtcNow;
        var cards = new List<GroupCard>();
        foreach (var summary in found)
        {
            bool member = summary.Relation is GroupRelation.Member or GroupRelation.Organizer, roster = member || summary.CanManage;
            var detail = roster ? (await sender.Send(new GetGroupDetailQuery(actor, summary.Id), cancellationToken)).Value : null;
            var next = member ? await NextAsync(actor.GuildId, summary.Id, now) : null;
            var live = member && await sender.Send(new GetGroupLiveQuery(actor, summary.Id), cancellationToken) is { IsSuccess: true } playing ? playing.Value : null;
            cards.Add(new GroupCard(summary.Id, summary.Name, summary.Description, summary.Open, summary.Relation, summary.CanManage, summary.OrganizerId,
                summary.MemberCount, detail?.Members ?? [], stamps.TryGetValue(summary.Id, out var at) ? at : null,
                backgrounds.TryGetValue(summary.Id, out var wide) ? wide : null, tags.GetValueOrDefault(summary.Id) ?? [],
                summary.Games, next?.Title, next?.Start, live?.Playing.Count ?? 0, detail?.JoinRequests.Length ?? 0));
        }
        bool canCreate = (await sender.Send(new CanCreateGroupQuery(actor, [.. query.Roles]), cancellationToken)).Value;
        return new GroupList(cards, canCreate, actor.CanModerate);
    }

    public async Task<Result<GroupPage>> Handle(GetGroupPageQuery query, CancellationToken cancellationToken)
    {
        var (actor, groupId) = query;
        var found = await sender.Send(new GetGroupDetailQuery(actor, groupId), cancellationToken);
        if (found.IsFailure)
            return Result.Failure<GroupPage>(found.Error);
        var group = found.Value;
        var summary = group.Summary;
        bool member = summary.Relation is GroupRelation.Member or GroupRelation.Organizer;
        var stamps = await images.StampsAsync(actor.GuildId, cancellationToken: cancellationToken);
        var backgrounds = await images.StampsAsync(actor.GuildId, GroupPicture.Background, cancellationToken);
        var tags = (await sender.Send(new GetGroupTagsQuery(actor.GuildId), cancellationToken)).Value.GetValueOrDefault(groupId) ?? [];
        var interest = group.CanViewRoster && await sender.Send(new GetGroupGameInterestQuery(actor, groupId), cancellationToken) is { IsSuccess: true } wishes ? wishes.Value : null;
        var live = group.CanViewRoster && await sender.Send(new GetGroupLiveQuery(actor, groupId), cancellationToken) is { IsSuccess: true } playing ? playing.Value : null;
        var recent = live?.Recent.Where(item => item.EndedAt is not null).Take(MaxRecent).ToArray() ?? [];
        var pictures = await artwork.PicturesAsync((live?.Playing.Select(item => item.Game) ?? []).Concat(recent.Select(item => item.Game)), cancellationToken);
        string? Picture(string game) => pictures.GetValueOrDefault(GameArtwork.Key(game));
        bool watch = group.CanViewRoster && (tags.Any(tag => tag is "series" or "films" or "anime")
            || await sender.Send(new Watch.GetWatchlistQuery(actor, groupId), cancellationToken) is { IsSuccess: true, Value.Entries.Count: > 0 });
        var games = new List<GroupPageGame>();
        foreach (var game in group.Games)
        {
            var info = game is { Provider: GroupGame.IgdbProvider, ExternalId: { } id } ? await catalog.GetAsync(new(game.Provider, id), cancellationToken) : null;
            var said = interest?.Games.GetValueOrDefault(game.Id);
            string? steam = game.SteamAppId ?? info?.SteamAppId;
            games.Add(new GroupPageGame(game.Id, game.Name, game.Provider, game.ExternalId, steam is not null ? SteamApps.StoreUrl(steam) : info?.Url,
                steam is not null ? $"https://cdn.akamai.steamstatic.com/steam/apps/{steam}/header.jpg" : info?.ImageUrl, said?.Want ?? [], said?.Can ?? [], said?.Wont ?? []));
        }
        return new GroupPage(summary.Id, summary.Name, summary.Description, summary.Open, summary.Relation, summary.CanManage, group.CanLeave, group.CanViewRoster,
            summary.OrganizerId, summary.MemberCount, stamps.TryGetValue(groupId, out var at) ? at : null,
            backgrounds.TryGetValue(groupId, out var wide) ? wide : null, tags, group.Members, group.Invites, group.JoinRequests,
            group.LinkedAccounts, games, group.Suggestions.Select(item => new GroupPageSuggestion(item.Id, item.Name, item.SuggestedBy, item.At)).ToArray(),
            interest?.Popular.Select(item => new GroupWantedGame(item.Name, item.Provider, item.ExternalId, item.Want)).ToArray() ?? [],
            live?.Playing.Select(item => new GroupPlay(item.UserId, item.Game, item.Since, null, Picture(item.Game))).ToArray() ?? [],
            recent.Select(item => new GroupPlay(item.UserId, item.Game, item.StartedAt, item.EndedAt, Picture(item.Game))).ToArray(),
            member && live is not null ? new GroupSharing(live.Share, (await sender.Send(new GetMyStatsQuery(actor.UserId), cancellationToken)).Value.Shares) : null,
            group.CanViewRoster ? GameStats.GamesOf(group.Games) : [], watch);
    }

    public async Task<Result<GroupWeek>> Handle(GetGroupWeekQuery query, CancellationToken cancellationToken)
    {
        var (actor, groupId, zone) = query;
        var first = await sender.Send(new GetGroupAvailabilityBoardQuery(actor, groupId, null, zone), cancellationToken);
        if (first.IsFailure)
            return Result.Failure<GroupWeek>(first.Error);
        var days = new List<GroupDay>();
        foreach (var date in first.Value.Days)
        {
            var board = date == first.Value.Date ? first.Value : (await sender.Send(new GetGroupAvailabilityBoardQuery(actor, groupId, date, zone), cancellationToken)).Value;
            var people = board.Rows.Select(row => new GroupDayHours(row.UserId, HourSpans.Of(row))).ToArray();
            // Counted from the same stretches that are shown, so nobody is free during their do-not-disturb.
            days.Add(new GroupDay(date, people, Enumerable.Range(0, 24).Select(hour => people.Count(person => person.Spans.Any(span =>
                span.Kind == HourKind.Free && span.From < (hour + 1) * 60 && span.To > hour * 60))).ToArray()));
        }
        var now = clock.UtcNow;
        var coming = (await events.ListForGroupAsync(actor.GuildId, groupId, now)).Where(details => details.Event.CanceledAt is null)
            .Select(details => (details.Event.Id, Next: details.Occurrences.Where(date => date.End > now && date.Status != OccurrenceStatus.Canceled).MinBy(date => date.Start)))
            .Where(item => item.Next is not null).OrderBy(item => item.Next!.Start).Take(MaxEvents).ToArray();
        var shown = new List<PlanEventDetails>();
        foreach (var (id, next) in coming)
            if (await sender.Send(new GetPlanEventQuery(actor.GuildId, actor.UserId, id, next!.Date), cancellationToken) is { IsSuccess: true } details)
                shown.Add(details.Value);
        return new GroupWeek(first.Value.TimeZone, first.Value.Today, days, GroupWeeks.Best(days), shown);
    }

    private async Task<(string Title, DateTimeOffset Start)?> NextAsync(ulong guildId, Guid groupId, DateTimeOffset now) =>
        (await events.ListForGroupAsync(guildId, groupId, now)).Where(details => details.Event.CanceledAt is null)
            .SelectMany(details => details.Occurrences.Where(date => date.Status != OccurrenceStatus.Canceled && date.End > now).Select(date => (details.Event.Title, date.Start)))
            .OrderBy(item => item.Start).Select(item => ((string, DateTimeOffset)?)item).FirstOrDefault();
}
