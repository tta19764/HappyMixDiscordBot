using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Groups;
using HappyMix.Application.Live;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>What the bot posts for the whole group. Only the organizer (or a moderator) gets and changes it.</summary>
/// <param name="Playing">Someone starts playing.</param>
/// <param name="Results">Games members played together.</param>
/// <param name="Weekly">The Monday summary.</param>
public sealed record GroupPosts(GroupChannelPosts Channel, bool Playing, bool Results, bool Weekly);

/// <param name="Mine">Null for someone who isn't in the group.</param>
/// <param name="ChannelName">The channel the group's posts go to, or null when nothing is posted.</param>
/// <param name="Posts">Only for whoever manages the group, with the channels to choose from.</param>
public sealed record GroupNotifications(GroupMessages? Mine, string? ChannelName, GroupPosts? Posts, IReadOnlyList<TextChannel> Channels, int DefaultReminderMinutes);

/// <summary>A group's Notifications page: private messages, and posts in the group's channel.</summary>
[Route("api/v1/servers/{guildId}/groups/{groupId:guid}/notifications")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class GroupNotificationsController(ISender sender, IDashboardDiscord discord) : ApiController
{
    [HttpGet(Name = "getGroupNotifications")]
    public async Task<ActionResult<GroupNotifications>> Get(ulong guildId, Guid groupId, CancellationToken cancellationToken)
    {
        var live = await sender.Send(new GetGroupLiveQuery(Member.Actor, groupId), cancellationToken);
        if (live.IsFailure)
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, live.Error.Code, Host.Translate(live.Error.Description));
        var mine = await sender.Send(new GetGroupMessagesQuery(Member.Actor, groupId), cancellationToken);
        var channel = await discord.GroupPostsAsync(guildId, groupId, cancellationToken);
        GroupPosts? posts = null;
        if (live.Value.CanManage)
        {
            var results = (await sender.Send(new GetRecapChannelQuery(guildId, groupId), cancellationToken)).Value;
            posts = new GroupPosts(channel.Posts, live.Value.PostInChannel, results.Post, results.Digest);
        }
        return new GroupNotifications(mine.IsSuccess ? mine.Value : null, channel.Posts.Enabled ? channel.ChannelName : null, posts,
            posts is null ? [] : await discord.VoteChannelsAsync(guildId, UserId, cancellationToken), channel.DefaultReminderMinutes);
    }

    [HttpPut("mine", Name = "saveGroupMessages")]
    public async Task<ActionResult<GroupMessages>> SaveMine(ulong guildId, Guid groupId, GroupMessages messages, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveGroupMessagesCommand(Member.Actor, groupId, messages), cancellationToken));

    [HttpPut("posts", Name = "saveGroupPosts")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SavePosts(ulong guildId, Guid groupId, GroupPosts posts, bool create, CancellationToken cancellationToken)
    {
        // The channel first: it checks who asks and what the bot may do there.
        if (await discord.SaveGroupPostsAsync(guildId, UserId, groupId, posts.Channel, create, cancellationToken) is { } problem)
            return Refused(new ErrorDescriptor("Group.Channel", problem));
        if (await sender.Send(new SetLiveChannelCommand(Member.Actor, groupId, posts.Playing), cancellationToken) is { IsFailure: true } live)
            return Refused(live.Error);
        var results = await sender.Send(new SetRecapChannelCommand(Member.Actor, groupId, posts.Results, posts.Weekly), cancellationToken);
        return results.IsFailure ? Refused(results.Error) : NoContent();
    }

    /// <summary>Posts a short message in the saved channel, so the organizer sees that it works.</summary>
    [HttpPost("test", Name = "testGroupChannel")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Test(ulong guildId, Guid groupId, CancellationToken cancellationToken) =>
        await discord.TestGroupPostsAsync(guildId, UserId, groupId, cancellationToken) is { } problem ? Refused(new ErrorDescriptor("Group.Channel", problem)) : NoContent();
}
