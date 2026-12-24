using Discord.WebSocket;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Groups;
using HappyMix.Application.Guilds;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Application.Abstractions.Polls;
using HappyMix.Application.Clips;
using HappyMix.Application.Coins;
using HappyMix.Application.Events;
using HappyMix.Application.Looks;
using HappyMix.Application.Polls;
using HappyMix.Application.Soundpad;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Bot.Services;

/// <summary>
/// After commands that change what others see: votes started or ended (a notice for whoever may vote), a clip made a server
/// favourite (a notice for who posted it), and live page refreshes for everything in <see cref="LiveTopics"/>.
/// </summary>
internal sealed class LiveNoticeBehavior<TRequest, TResponse>(LiveHub hub, DashboardNotices notices, IPollStore polls,
    IClipStore clips, IServiceProvider services) : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        var response = await next(cancellationToken);
        if (response is not Result { IsSuccess: true } result)
            return response;
        foreach (var topic in LiveTopics.Of(request, result))
            if (topic.GuildId is { } guildId)
                hub.Refresh(guildId, topic.Name, TimeSpan.FromSeconds(topic.AtMostEverySeconds));
            else
                hub.RefreshEverywhere(topic.Name, TimeSpan.FromSeconds(topic.AtMostEverySeconds));
        switch (request)
        {
            case CreatePollCommand create when response is Result<Guid> created:
                await PollNoticeAsync(create.Actor.GuildId, created.Value, "PollStarted", cancellationToken);
                break;
            case ClosePollCommand close:
                await PollNoticeAsync(close.Actor.GuildId, close.PollId, "PollEnded", cancellationToken);
                break;
            case HappyMix.Application.Activity.AddVoiceWorkHoursCommand or HappyMix.Application.Activity.RemoveVoiceWorkHoursCommand:
                services.GetRequiredService<VoiceHabitTracker>().WorkHoursChanged();
                break;
            case GiveLookCommand given when given.UserId != given.By:
                await notices.AddAsync(given.GuildId, given.UserId, "LookGiven", ["App_Look_" + given.LookId.Replace('-', '_')], $"/coins/{given.GuildId}?tab=looks",
                    $"look-given:{Guid.NewGuid()}", cancellationToken);
                break;
            case SetClipFavoriteCommand { Server: true, Favorite: true } favorite:
                if (await clips.GetAsync(favorite.GuildId, favorite.ClipId, cancellationToken) is { } clip && clip.AuthorId != favorite.UserId)
                    await notices.AddAsync(clip.GuildId, clip.AuthorId, "ClipServerFavorite", [clip.GameName],
                        $"/clips/{clip.GuildId}/favorites#clip-{Uri.EscapeDataString(clip.ClipId)}", $"clipfav:{clip.ClipId}", cancellationToken);
                break;
        }
        return response;
    }

    /// <summary>Everyone the vote is for, except whoever started it: the whole server, the group's members or the chosen people.</summary>
    private async Task PollNoticeAsync(ulong guildId, Guid pollId, string kind, CancellationToken cancellationToken)
    {
        if (await polls.GetAsync(guildId, pollId) is not { } poll)
            return;
        string url = $"/votes/{guildId}#poll-{poll.Id}";
        string question = poll.Question.Length > 120 ? poll.Question[..117] + "…" : poll.Question;
        if (poll.Everyone && poll.GroupId is null)
        {
            await notices.AddAsync(guildId, NoticeAudience.Everyone, kind, [question], url, $"{kind}:{poll.Id}", true, [poll.CreatorId], null, cancellationToken);
            return;
        }
        IEnumerable<ulong> members = poll.Audience;
        var written = new HashSet<ulong>();
        if (poll.GroupId is { } groupId
            && await services.GetRequiredService<ISender>().Send(new GetVisibleGroupsQuery(new GroupActor(guildId, poll.CreatorId, CanModerate: true), false),
                cancellationToken) is { IsSuccess: true } visible
            && visible.Value.FirstOrDefault(group => group.Id == groupId) is { } group)
        {
            members = group.Members.Append(group.OrganizerId);
            if (kind == "PollStarted")
                foreach (ulong member in members.Where(member => member != poll.CreatorId).Distinct())
                    if (await services.GetRequiredService<ISender>().Send(new GetGroupMessageChoicesQuery(guildId, groupId, member), cancellationToken) is { IsSuccess: true, Value.Votes: true }
                        && await services.GetRequiredService<DiscordGroupNotifier>().WriteAsync(new GroupNotice(GroupNoticeKind.VoteStarted, guildId, groupId, group.Name, member,
                            poll.CreatorId, question, poll.Id), cancellationToken))
                        written.Add(member);
        }
        await notices.AddAsync(guildId, members.Where(member => member != poll.CreatorId), kind, [question], url, written, cancellationToken);
    }
}

/// <summary>Event messages also go to the bell: an invitation, a confirmed date or a cancelled one (once, on the first try).</summary>
internal sealed class NoticingEventNotifier(DiscordEventNotifier inner, DashboardNotices notices, LiveHub hub, ISender sender) : IEventNotifier
{
    public async Task<EventDeliveryOutcome> SendAsync(EventOutboxItem item, CancellationToken cancellationToken)
    {
        // Someone who switched these messages off for the group still finds the event in the bell and on the site.
        bool wanted = item.Event.GroupId is not { } groupId
            || (await sender.Send(new GetGroupMessageChoicesQuery(item.Event.GuildId, groupId, item.UserId), cancellationToken)).Value.Events;
        var outcome = wanted ? await inner.SendAsync(item, cancellationToken) : EventDeliveryOutcome.Sent;
        if (item.Attempts == 0)
        {
            string kind = item.Kind switch
            {
                EventNotificationKind.Invite => "EventInvite",
                EventNotificationKind.Confirmed => "EventConfirmed",
                _ => "EventCanceled"
            };
            // A message that waits for a reconnect still comes in Discord.
            string date = item.Occurrence.Date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
            await notices.AddAsync(item.Event.GuildId, item.UserId, kind, [item.Event.Title, date], $"/events/{item.Event.GuildId}/{item.Event.Id}",
                $"{kind}:{item.Event.Id}:{item.Occurrence.Date:yyyyMMdd}:{item.UserId}", wanted, null, outcome == EventDeliveryOutcome.Undeliverable ? null : [item.UserId], cancellationToken);
            hub.Refresh(item.Event.GuildId, "events");
        }
        return outcome;
    }
}

/// <summary>Group messages also go to the bell: join requests and answers, and game suggestions.</summary>
internal sealed class NoticingGroupNotifier(DiscordGroupNotifier inner, DashboardNotices notices, DiscordSocketClient discord, ISender sender) : IGroupNotifier
{
    public async Task NotifyAsync(GroupNotice notice, CancellationToken cancellationToken)
    {
        bool wanted = notice.Kind != GroupNoticeKind.JoinRequested
            || (await sender.Send(new GetGroupMessageChoicesQuery(notice.GuildId, notice.GroupId, notice.RecipientId), cancellationToken)).Value.JoinRequests;
        bool written = wanted && await inner.WriteAsync(notice, cancellationToken);
        string actor = discord.GetGuild(notice.GuildId)?.GetUser(notice.ActorId)?.DisplayName ?? "—";
        await notices.AddAsync(notice.GuildId, notice.RecipientId, "Group" + notice.Kind, [notice.GroupName, actor, notice.Detail ?? ""],
            $"/groups/{notice.GuildId}/{notice.GroupId}", null, wanted, null, written ? [notice.RecipientId] : null, cancellationToken);
    }
}
