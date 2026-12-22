using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Polls;
using HappyMix.Application.Coins;
using HappyMix.Application.Guilds;
using HappyMix.Application.Polls;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Plan;

/// <param name="Votes">Extra votes of a coin vote included.</param>
public sealed record PlanVoteOption(int Position, string Label, string? Url, string? ImageUrl, int Votes, IReadOnlyList<ulong> Voters);

/// <summary>A vote with its results. Options of a "will you play/buy" vote have fixed answers, shown translated by position.</summary>
/// <param name="Audience">How many people can vote, when known.</param>
/// <param name="InDiscord">A Discord poll: votes are given in Discord.</param>
/// <param name="Extra">Extra votes the member bought in a coin vote.</param>
public sealed record PlanVote(Guid PollId, Guid? GroupId, string? GroupName, ulong CreatorId, PollPurpose Purpose, string Question, bool Multiple,
    bool CoinVotes, DateTimeOffset ClosesAt, DateTimeOffset? EndedAt, int Voters, int? Audience, bool InDiscord, string? DiscordUrl, bool CanVote,
    bool CanEnd, int Extra, IReadOnlyList<PlanVoteOption> Options, IReadOnlyList<int> Mine);

/// <summary>What extra votes cost: <see cref="Price"/> × (to² − from²).</summary>
public sealed record PlanVoteCoins(long Price, long Balance, int MaxExtra);

public sealed record PlanVotes(IReadOnlyList<PlanVote> Open, IReadOnlyList<PlanVote> Ended, PlanVoteCoins? Coins);

/// <summary>Votes of the server and of the member's groups.</summary>
public sealed record GetPlanVotesQuery(GroupActor Actor) : IQuery<PlanVotes>;

internal sealed class PlanVoteHandlers(IPollStore polls, IGuildGroupStore groups, IAccountLinkStore accountLinks, IClock clock, IMediaCatalog catalog,
    ICoinStore coins) : IQueryHandler<GetPlanVotesQuery, PlanVotes>
{
    private const int MaxEnded = 40;

    public async Task<Result<PlanVotes>> Handle(GetPlanVotesQuery query, CancellationToken cancellationToken)
    {
        var actor = query.Actor;
        var links = await accountLinks.LoadAsync(actor.GuildId);
        ulong viewer = links.Member(actor.UserId);
        var now = clock.UtcNow;
        var mine = (await groups.ListAsync(actor.GuildId)).Where(group => links.Includes(group.Members.Append(group.OrganizerId), actor.UserId)).ToArray();
        var found = new List<(Poll Poll, GuildGroup? Group)>();
        foreach (var group in mine.Prepend(null))
            foreach (var poll in await polls.ListAsync(actor.GuildId, group?.Id, PollRules.HistorySize, now))
                if (poll.Purpose == PollPurpose.Appeal ? poll.Audience.Contains(viewer)
                    : group is not null || poll.Everyone || poll.Audience.Contains(viewer) || poll.CreatorId == viewer)
                    found.Add((poll, group));

        var open = found.Where(item => !item.Poll.IsClosed(now)).OrderBy(item => item.Poll.ClosesAt).ToArray();
        var ended = found.Where(item => item.Poll.IsClosed(now)).OrderByDescending(item => item.Poll.EndedAt).Take(MaxEnded).ToArray();
        var pictures = new Dictionary<MediaRef, string>();
        foreach (var reference in open.SelectMany(item => item.Poll.Options).Select(option => option.Media).OfType<MediaRef>().Distinct())
            if (await catalog.GetAsync(reference, cancellationToken) is { ImageUrl: { } picture })
                pictures[reference] = picture;

        PlanVote View((Poll Poll, GuildGroup? Group) item)
        {
            var (poll, group) = item;
            bool closed = poll.IsClosed(now);
            int? audience = poll.Audience.Count > 0 && !poll.Everyone ? poll.Audience.Count
                : group is not null ? links.Members(group.Members.Append(group.OrganizerId)).Length : null;
            return new PlanVote(poll.Id, poll.GroupId, group?.Name, poll.CreatorId, poll.Purpose, poll.Question, poll.Multiple, poll.CoinVotes,
                poll.ClosesAt, closed ? poll.EndedAt : null, poll.Votes.Select(vote => vote.UserId).Distinct().Count(), audience,
                poll is { Native: true, MessageId: not null },
                poll is { ChannelId: { } channel, MessageId: { } message } ? $"https://discord.com/channels/{poll.GuildId}/{channel}/{message}" : null,
                !closed && (poll.Everyone || poll.Audience.Contains(viewer) || (group is not null && poll.Audience.Count == 0)),
                !closed && poll.Purpose != PollPurpose.Appeal && (poll.CreatorId == viewer || (group is not null && (actor.CanModerate || links.Same(group.OrganizerId, actor.UserId)))),
                poll.Boosts.GetValueOrDefault(viewer),
                poll.Options.OrderBy(option => option.Position).Select(option => new PlanVoteOption(option.Position, option.Label, option.Url,
                    option.Media is { } media ? pictures.GetValueOrDefault(media) : null, poll.Count(option.Position),
                    poll.Votes.Where(vote => vote.Position == option.Position).Select(vote => vote.UserId).ToArray())).ToArray(),
                poll.Votes.Where(vote => vote.UserId == viewer).Select(vote => vote.Position).ToArray());
        }

        var settings = await coins.GetSettingsAsync(actor.GuildId, cancellationToken);
        return new PlanVotes(open.Select(View).ToArray(), ended.Select(View).ToArray(), settings.Enabled ? new PlanVoteCoins(CoinRules.VotePrice(settings),
            await coins.BalanceAsync(actor.GuildId, actor.UserId, cancellationToken), CoinRules.MaxExtraVotes) : null);
    }
}
