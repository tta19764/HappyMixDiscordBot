using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Polls;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Home;

/// <summary>An event date waiting for the member's answer. For a repeating event it is the next unanswered date.</summary>
public sealed record HomeInvitation(Guid EventId, DateOnly Date, string Title, DateTimeOffset Start, DateTimeOffset End, string? GroupName,
    ulong OrganizerId, IReadOnlyList<ulong> Going, bool Repeats);

public sealed record HomeVoteOption(int Position, string Label, int Votes, string? ImageUrl);

/// <summary>An open vote the member hasn't voted in. <see cref="InDiscord"/> marks Discord polls, which take votes only there.</summary>
/// <param name="Purpose">Answers of buy and play votes are the same everywhere, so the page shows them in the reader's language.</param>
public sealed record HomeVote(Guid PollId, Guid? GroupId, string? GroupName, string Question, bool Multiple, DateTimeOffset ClosesAt, int Voters,
    int? Audience, bool InDiscord, PollPurpose Purpose, IReadOnlyList<HomeVoteOption> Options, IReadOnlyList<int> Mine)
{
    public static HomeVote From(Poll poll, string? groupName, ulong viewer, IReadOnlyDictionary<MediaRef, string>? pictures = null) => new(poll.Id, poll.GroupId, groupName, poll.Question, poll.Multiple,
        poll.ClosesAt, poll.Votes.Select(vote => vote.UserId).Distinct().Count(), poll.Everyone || poll.Audience.Count == 0 ? null : poll.Audience.Count,
        poll is { Native: true, MessageId: not null }, poll.Purpose,
        poll.Options.OrderBy(option => option.Position).Select(option => new HomeVoteOption(option.Position, option.Label, poll.Count(option.Position),
            option.Media is { } media ? pictures?.GetValueOrDefault(media) : null)).ToArray(),
        poll.Votes.Where(vote => vote.UserId == viewer).Select(vote => vote.Position).ToArray());
}

/// <summary>Someone who asked to join a group the member organizes.</summary>
public sealed record HomeJoinRequest(Guid GroupId, string GroupName, ulong UserId);

public sealed record HomeNeeds(IReadOnlyList<HomeInvitation> Invitations, IReadOnlyList<HomeVote> Votes, IReadOnlyList<HomeJoinRequest> JoinRequests);

/// <summary>What waits for the member's answer: invitations, open votes and requests to join their groups.</summary>
public sealed record GetHomeNeedsQuery(GroupActor Actor) : IQuery<HomeNeeds>;

/// <summary>Numbers shown next to the menu's areas.</summary>
/// <param name="Coins">The member's balance, shown next to their name; null when coins are off.</param>
public sealed record NavigationCounts(int Plan, int Groups, int Admin, long? Coins);

/// <param name="Administrator">Whether to count people waiting in the newcomer queue.</param>
public sealed record GetNavigationCountsQuery(GroupActor Actor, bool Administrator) : IQuery<NavigationCounts>;

internal sealed class HomeNeedsHandlers(IEventStore events, IGuildGroupStore groups, IPollStore polls, IAccountLinkStore accountLinks, IClock clock,
    INewcomerStore newcomers, ICoinStore coins, IMediaCatalog catalog) : IQueryHandler<GetHomeNeedsQuery, HomeNeeds>, IQueryHandler<GetNavigationCountsQuery, NavigationCounts>
{
    /// <summary>Later dates of a long series would only be noise.</summary>
    private static readonly TimeSpan InvitationWindow = TimeSpan.FromDays(14);

    public async Task<Result<HomeNeeds>> Handle(GetHomeNeedsQuery query, CancellationToken cancellationToken) =>
        await LoadAsync(query.Actor, true, cancellationToken);

    public async Task<Result<NavigationCounts>> Handle(GetNavigationCountsQuery query, CancellationToken cancellationToken)
    {
        var needs = await LoadAsync(query.Actor, false, cancellationToken);
        return new NavigationCounts(needs.Invitations.Count + needs.Votes.Count, needs.JoinRequests.Count,
            query.Administrator ? await newcomers.PendingCountAsync(query.Actor.GuildId, cancellationToken) : 0,
            (await coins.GetSettingsAsync(query.Actor.GuildId, cancellationToken)).Enabled
                ? await coins.BalanceAsync(query.Actor.GuildId, query.Actor.UserId, cancellationToken) : null);
    }

    private async Task<HomeNeeds> LoadAsync(GroupActor actor, bool withPictures, CancellationToken cancellationToken)
    {
        var links = await accountLinks.LoadAsync(actor.GuildId);
        ulong viewer = links.Member(actor.UserId);
        var now = clock.UtcNow;
        var all = await groups.ListAsync(actor.GuildId);
        var mine = all.Where(group => links.Includes(group.Members.Append(group.OrganizerId), actor.UserId)).ToArray();

        var invitations = new List<HomeInvitation>();
        foreach (var details in await events.ListForUserAsync(actor.GuildId, viewer, now))
        {
            if (details.Event.CanceledAt is not null || details.Event.OrganizerId == viewer || !details.Invitees.Contains(viewer))
                continue;
            var next = details.Occurrences.Where(date => date.Status != OccurrenceStatus.Canceled && date.End > now && date.Start <= now + InvitationWindow
                && !details.Responses.Any(answer => answer.UserId == viewer && answer.Date == date.Date)).MinBy(date => date.Start);
            if (next is not null)
                invitations.Add(new HomeInvitation(details.Event.Id, next.Date, details.Event.Title, next.Start, next.End,
                    all.FirstOrDefault(group => group.Id == details.Event.GroupId)?.Name, details.Event.OrganizerId,
                    details.Responses.Where(answer => answer.Date == next.Date && answer.Accepted).Select(answer => answer.UserId)
                        .Prepend(details.Event.OrganizerId).Distinct().ToArray(), details.Event.Recurrence != EventRecurrence.Once));
        }

        var votes = new List<HomeVote>();
        var pictures = new Dictionary<MediaRef, string>();
        async Task AddVotesAsync(GuildGroup? group)
        {
            foreach (var poll in await polls.ListAsync(actor.GuildId, group?.Id, 0, now))
            {
                bool forViewer = poll.Everyone || poll.Audience.Contains(viewer) || (group is not null && poll.Audience.Count == 0);
                // Appeals are decided by the administrators they were sent to.
                if (poll.IsClosed(now) || !forViewer || (poll.Purpose == PollPurpose.Appeal && !poll.Audience.Contains(viewer))
                    || poll.Votes.Any(vote => vote.UserId == viewer))
                    continue;
                foreach (var reference in withPictures ? poll.Options.Select(option => option.Media).OfType<MediaRef>() : [])
                    if (!pictures.ContainsKey(reference) && await catalog.GetAsync(reference, cancellationToken) is { ImageUrl: { } picture })
                        pictures[reference] = picture;
                votes.Add(HomeVote.From(poll, group?.Name, viewer, pictures));
            }
        }
        await AddVotesAsync(null);
        foreach (var group in mine)
            await AddVotesAsync(group);

        return new HomeNeeds(invitations.OrderBy(item => item.Start).ToArray(), votes.OrderBy(item => item.ClosesAt).ToArray(),
            mine.Where(group => links.Same(group.OrganizerId, actor.UserId))
                .SelectMany(group => (group.JoinRequests ?? []).Where(id => !links.Includes(group.Members, id))
                    .Select(id => new HomeJoinRequest(group.Id, group.Name, id))).ToArray());
    }
}
