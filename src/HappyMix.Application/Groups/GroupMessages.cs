using System.Text.Json;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Guilds;
using HappyMix.Application.Live;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Groups;

/// <summary>The private messages about a group a member chooses. The dashboard's bell isn't affected.</summary>
/// <param name="ReminderMinutes">A message this long before a confirmed event they are going to; null for none.</param>
/// <param name="Events">Invitations, confirmed and cancelled dates.</param>
/// <param name="Votes">A new vote in the group.</param>
/// <param name="JoinRequests">For the organizer: someone asks to join.</param>
public sealed record GroupMessageChoices(int? ReminderMinutes = null, bool Events = true, bool Votes = false, bool JoinRequests = true)
{
    public static readonly GroupMessageChoices Default = new();
    public const int MaxReminderMinutes = 1440;
}

/// <param name="Playing">A message when someone starts playing.</param>
/// <param name="Episodes">New episodes from group watchlists; one choice for all the member's groups.</param>
public sealed record GroupMessages(GroupMessageChoices Choices, bool Playing, EpisodeDeliveryMode Episodes);

public sealed record GetGroupMessagesQuery(GroupActor Actor, Guid GroupId) : IQuery<GroupMessages>;

public sealed record SaveGroupMessagesCommand(GroupActor Actor, Guid GroupId, GroupMessages Messages) : ICommand<GroupMessages>;

/// <summary>What one person chose, for the parts of the bot that send the messages.</summary>
public sealed record GetGroupMessageChoicesQuery(ulong GuildId, Guid GroupId, ulong UserId) : IQuery<GroupMessageChoices>;

internal sealed class GroupMessageHandlers(ISender sender, IDashboardPreferenceStore preferences, IWatchStore watch) : IQueryHandler<GetGroupMessagesQuery, GroupMessages>,
    ICommandHandler<SaveGroupMessagesCommand, GroupMessages>, IQueryHandler<GetGroupMessageChoicesQuery, GroupMessageChoices>
{
    private static readonly ErrorDescriptor MembersOnly = new("Group.MembersOnly", "Group_MessagesMembersOnly");

    public async Task<Result<GroupMessageChoices>> Handle(GetGroupMessageChoicesQuery query, CancellationToken cancellationToken) =>
        await ChoicesAsync(query.GuildId, query.GroupId, query.UserId, cancellationToken);

    public async Task<Result<GroupMessages>> Handle(GetGroupMessagesQuery query, CancellationToken cancellationToken)
    {
        if (await LiveAsync(query.Actor, query.GroupId, cancellationToken) is not { } live)
            return Result.Failure<GroupMessages>(MembersOnly);
        ulong user = query.Actor.UserId;
        return new GroupMessages(await ChoicesAsync(query.Actor.GuildId, query.GroupId, user, cancellationToken), live.Notify,
            (await watch.DeliveriesAsync([user], cancellationToken)).GetValueOrDefault(user)?.Mode ?? EpisodeDeliveryMode.GroupChannel);
    }

    public async Task<Result<GroupMessages>> Handle(SaveGroupMessagesCommand command, CancellationToken cancellationToken)
    {
        var (actor, groupId, messages) = command;
        if (await LiveAsync(actor, groupId, cancellationToken) is not { } live)
            return Result.Failure<GroupMessages>(MembersOnly);
        if (messages.Choices.ReminderMinutes is < 1 or > GroupMessageChoices.MaxReminderMinutes)
            return Result.Failure<GroupMessages>(new ErrorDescriptor("Group.Reminder", "Notifications_LeadTimeError"));
        if (live.Notify != messages.Playing
            && await sender.Send(new SetLiveSharingCommand(actor, groupId, live.Share, messages.Playing), cancellationToken) is { IsFailure: true } refused)
            return Result.Failure<GroupMessages>(refused.Error);
        var delivery = (await watch.DeliveriesAsync([actor.UserId], cancellationToken)).GetValueOrDefault(actor.UserId) ?? new EpisodeDelivery(actor.UserId);
        if (delivery.Mode != messages.Episodes)
            await watch.SaveDeliveryAsync(delivery with { Mode = messages.Episodes }, cancellationToken);
        await preferences.SaveAsync(actor.GuildId, actor.UserId, Key(groupId),
            messages.Choices == GroupMessageChoices.Default ? null : JsonSerializer.Serialize(messages.Choices), cancellationToken);
        return messages;
    }

    /// <summary>The live settings, for members only: people who just moderate the group get no messages about it.</summary>
    private async Task<GroupLive?> LiveAsync(GroupActor actor, Guid groupId, CancellationToken cancellationToken) =>
        await sender.Send(new GetGroupDetailQuery(actor, groupId), cancellationToken) is { IsSuccess: true, Value.Summary.Relation: GroupRelation.Member or GroupRelation.Organizer }
        && await sender.Send(new GetGroupLiveQuery(actor, groupId), cancellationToken) is { IsSuccess: true } live ? live.Value : null;

    private async Task<GroupMessageChoices> ChoicesAsync(ulong guildId, Guid groupId, ulong userId, CancellationToken cancellationToken)
    {
        try
        {
            return await preferences.GetAsync(guildId, userId, Key(groupId), cancellationToken) is { } saved
                ? JsonSerializer.Deserialize<GroupMessageChoices>(saved) ?? GroupMessageChoices.Default : GroupMessageChoices.Default;
        }
        catch (JsonException)
        {
            return GroupMessageChoices.Default;
        }
    }

    private static string Key(Guid groupId) => $"group-messages:{groupId:N}";
}
