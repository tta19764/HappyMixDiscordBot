using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Groups;
using HappyMix.Application.Guilds;
using HappyMix.Application.Live;
using HappyMix.Application.Players;
using HappyMix.Application.Polls;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Game">The first game, by name; <paramref name="Steam"/> is its Steam number or store link.</param>
public sealed record NewGroup([Required, MaxLength(100)] string Name, [MaxLength(500)] string? Description, [MaxLength(200)] string? Game, [MaxLength(300)] string? Steam, bool Open);

/// <param name="RoleSyncFailed">Saved, but Discord didn't take the role change; a moderator can repair it.</param>
public sealed record GroupSaved(Guid? GroupId, bool RoleSyncFailed);

public sealed record GroupAnswer(bool Accept);

public sealed record GroupInvite(ulong MemberId);

/// <param name="Delivered">False when Discord couldn't deliver the message; the invitation still waits on the Groups page.</param>
public sealed record GroupInvited(bool Delivered, bool RoleSyncFailed);

/// <param name="Provider">steam or igdb when the game was picked from a search, with its <paramref name="ExternalId"/>.</param>
public sealed record GroupGameEntry([Required, MaxLength(200)] string Name, [MaxLength(300)] string? Steam, [MaxLength(20)] string? Provider, [MaxLength(50)] string? ExternalId);

public sealed record GameMark(GamePreference Mark);

public sealed record GroupAbout([MaxLength(500)] string? Description, [Required, MaxLength(20)] IReadOnlyList<string> Tags, bool Open);

public sealed record GroupSharingChoice(bool Playing, bool Stats);

/// <summary>The Groups pages: the list, joining and inviting, members, games and the settings of one group.</summary>
[Route("api/v1/servers/{guildId}/groups")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class GroupsController(ISender sender, IDashboardDiscord discord, IGroupImageStore images, TimeProvider clock) : ApiController
{
    private const string PicturePath = "{groupId:guid}/{picture:regex(^(image|background)$)}";

    [HttpGet(Name = "getGroups")]
    public async Task<ActionResult<GroupList>> List(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetGroupCardsQuery(Member.Actor, await discord.RolesAsync(guildId, UserId, cancellationToken)), cancellationToken));

    [HttpPost(Name = "createGroup")]
    public async Task<ActionResult<GroupSaved>> Create(ulong guildId, NewGroup input, CancellationToken cancellationToken)
    {
        var roles = await discord.RolesAsync(guildId, UserId, cancellationToken);
        GroupGameInput[] games = string.IsNullOrWhiteSpace(input.Game) && string.IsNullOrWhiteSpace(input.Steam) ? [] : [new(input.Game ?? "", input.Steam)];
        var created = await sender.Send(new CreateGroupCommand(Member.Actor, input.Name, input.Description, [.. roles], games), cancellationToken);
        if (created is { IsSuccess: true, Value.GroupId: { } id } && input.Open)
            await sender.Send(new SetGroupOpenCommand(Member.Actor, id, true), cancellationToken);
        return Saved(created);
    }

    /// <summary>Makes every member's Discord roles match the saved groups. Moderators only.</summary>
    [HttpPost("repair-roles", Name = "repairAllGroupRoles")]
    public async Task<ActionResult<GroupSaved>> RepairAll(ulong guildId, CancellationToken cancellationToken) =>
        Saved(await sender.Send(new RepairGroupRolesCommand(Member.Actor, null), cancellationToken));

    [HttpGet("{groupId:guid}", Name = "getGroup")]
    public async Task<ActionResult<GroupPage>> Get(ulong guildId, Guid groupId, CancellationToken cancellationToken) =>
        Found(await sender.Send(new GetGroupPageQuery(Member.Actor, groupId), cancellationToken));

    [HttpDelete("{groupId:guid}", Name = "closeGroup")]
    public Task<ActionResult<GroupSaved>> Close(ulong guildId, Guid groupId, CancellationToken cancellationToken) =>
        RunAsync(groupId, name => new DeleteGroupCommand(Member.Actor, name), cancellationToken);

    /// <summary>Everyone's free hours for the next seven days, the best times and the coming events.</summary>
    [HttpGet("{groupId:guid}/week", Name = "getGroupWeek")]
    public async Task<ActionResult<GroupWeek>> Week(ulong guildId, Guid groupId, CancellationToken cancellationToken) =>
        Found(await sender.Send(new GetGroupWeekQuery(Member.Actor, groupId, Host.DefaultTimeZone), cancellationToken));

    [HttpPut("{groupId:guid}/invitation", Name = "answerGroupInvitation")]
    public Task<ActionResult<GroupSaved>> AnswerInvitation(ulong guildId, Guid groupId, GroupAnswer answer, CancellationToken cancellationToken) =>
        RunAsync(groupId, name => new ResolveGroupInviteCommand(Member.Actor, name, null, answer.Accept), cancellationToken);

    [HttpPut("{groupId:guid}/request", Name = "askToJoinGroup")]
    public Task<ActionResult<GroupSaved>> Ask(ulong guildId, Guid groupId, CancellationToken cancellationToken) =>
        RunAsync(groupId, _ => new RequestToJoinGroupCommand(Member.Actor, groupId), cancellationToken);

    [HttpDelete("{groupId:guid}/request", Name = "takeBackGroupRequest")]
    public Task<ActionResult<GroupSaved>> TakeBack(ulong guildId, Guid groupId, CancellationToken cancellationToken) =>
        RunAsync(groupId, _ => new CancelJoinRequestCommand(Member.Actor, groupId), cancellationToken);

    [HttpPost("{groupId:guid}/leave", Name = "leaveGroup")]
    public Task<ActionResult<GroupSaved>> Leave(ulong guildId, Guid groupId, CancellationToken cancellationToken) =>
        RunAsync(groupId, name => new LeaveGroupCommand(Member.Actor, name), cancellationToken);

    [HttpPost("{groupId:guid}/invites", Name = "inviteToGroup")]
    public async Task<ActionResult<GroupInvited>> Invite(ulong guildId, Guid groupId, GroupInvite input, CancellationToken cancellationToken)
    {
        var group = await sender.Send(new GetGroupDetailQuery(Member.Actor, groupId), cancellationToken);
        if (group.IsFailure)
            return Missing(group.Error);
        if ((await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(input.MemberId) is not { InServer: true, IsBot: false })
            return Refused(new ErrorDescriptor("Group.Invitee", "Choose_a_person_from_this_server_by_their_Discord_username"));
        var token = Guid.NewGuid();
        string name = group.Value.Summary.Name;
        var result = await sender.Send(new InviteGroupMemberCommand(Member.Actor, name, input.MemberId, token), cancellationToken);
        return result.IsFailure ? Refused(result.Error)
            : new GroupInvited(await discord.SendGroupInviteAsync(guildId, input.MemberId, name, token, cancellationToken), result.Value.RoleSyncFailed);
    }

    /// <summary>Removes a member, or takes an invitation back.</summary>
    [HttpDelete("{groupId:guid}/members/{memberId}", Name = "removeGroupMember")]
    public Task<ActionResult<GroupSaved>> Remove(ulong guildId, Guid groupId, ulong memberId, CancellationToken cancellationToken) =>
        RunAsync(groupId, name => new RemoveGroupMemberCommand(Member.Actor, name, memberId), cancellationToken);

    [HttpPost("{groupId:guid}/members/{memberId}/repair", Name = "repairGroupMember")]
    public Task<ActionResult<GroupSaved>> Repair(ulong guildId, Guid groupId, ulong memberId, CancellationToken cancellationToken) =>
        RunAsync(groupId, _ => new RepairGroupRolesCommand(Member.Actor, memberId), cancellationToken);

    /// <summary>Adds a game when the member manages the group, or suggests it to the organizer.</summary>
    [HttpPost("{groupId:guid}/games", Name = "addGroupGame")]
    public async Task<ActionResult<GroupSaved>> AddGame(ulong guildId, Guid groupId, GroupGameEntry game, CancellationToken cancellationToken)
    {
        var group = await sender.Send(new GetGroupDetailQuery(Member.Actor, groupId), cancellationToken);
        if (group.IsFailure)
            return Missing(group.Error);
        GroupCommand command = group.Value.Summary.CanManage
            ? new AddGroupGameCommand(Member.Actor, groupId, game.Name, game.Steam, game.Provider, game.ExternalId)
            : new SuggestGroupGameCommand(Member.Actor, groupId, game.Name, game.Steam, game.Provider, game.ExternalId);
        return Saved(await sender.Send(command, cancellationToken));
    }

    [HttpPut("{groupId:guid}/games/{gameId:guid}", Name = "updateGroupGame")]
    public Task<ActionResult<GroupSaved>> UpdateGame(ulong guildId, Guid groupId, Guid gameId, GroupGameEntry game, CancellationToken cancellationToken) =>
        RunAsync(groupId, _ => new UpdateGroupGameCommand(Member.Actor, groupId, gameId, game.Name, game.Steam), cancellationToken);

    [HttpDelete("{groupId:guid}/games/{gameId:guid}", Name = "removeGroupGame")]
    public Task<ActionResult<GroupSaved>> RemoveGame(ulong guildId, Guid groupId, Guid gameId, CancellationToken cancellationToken) =>
        RunAsync(groupId, _ => new RemoveGroupGameCommand(Member.Actor, groupId, gameId), cancellationToken);

    /// <summary>Whether the member wants to play a game of the group. It is the same mark as on My games.</summary>
    [HttpPut("{groupId:guid}/games/{gameId:guid}/mark", Name = "markGroupGame")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Mark(ulong guildId, Guid groupId, Guid gameId, GameMark input, CancellationToken cancellationToken)
    {
        var group = await sender.Send(new GetGroupPageQuery(Member.Actor, groupId), cancellationToken);
        if (group.IsFailure)
            return Missing(group.Error);
        if (group.Value.Games.FirstOrDefault(game => game.Id == gameId) is not { } game)
            return Missing(new ErrorDescriptor("Group.GameMissing", "Group_GameMissing"));
        var saved = await sender.Send(new AddPlayerGameCommand(UserId, game.Name, null, game.Provider, game.ExternalId, input.Mark), cancellationToken);
        return saved.IsFailure ? Refused(saved.Error) : NoContent();
    }

    [HttpPut("{groupId:guid}/suggestions/{suggestionId:guid}", Name = "answerGameSuggestion")]
    public Task<ActionResult<GroupSaved>> AnswerSuggestion(ulong guildId, Guid groupId, Guid suggestionId, GroupAnswer answer, CancellationToken cancellationToken) =>
        RunAsync(groupId, _ => new ResolveGameSuggestionCommand(Member.Actor, groupId, suggestionId, answer.Accept), cancellationToken);

    /// <summary>What the member shares: what they play (this group only) and their game stats (all their groups).</summary>
    [HttpPut("{groupId:guid}/sharing", Name = "setGroupSharing")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Share(ulong guildId, Guid groupId, GroupSharingChoice choice, CancellationToken cancellationToken)
    {
        var live = await sender.Send(new GetGroupLiveQuery(Member.Actor, groupId), cancellationToken);
        if (live.IsFailure)
            return Missing(live.Error);
        if (live.Value.Share != choice.Playing
            && await sender.Send(new SetLiveSharingCommand(Member.Actor, groupId, choice.Playing, live.Value.Notify), cancellationToken) is { IsFailure: true } refused)
            return Refused(refused.Error);
        if ((await sender.Send(new GetMyStatsQuery(UserId), cancellationToken)).Value.Shares != choice.Stats)
            await sender.Send(new SetStatsSharingCommand(UserId, choice.Stats, guildId), cancellationToken);
        return NoContent();
    }

    [HttpPut("{groupId:guid}/about", Name = "saveGroupAbout")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveAbout(ulong guildId, Guid groupId, GroupAbout about, CancellationToken cancellationToken)
    {
        var found = await sender.Send(new GetGroupDetailQuery(Member.Actor, groupId), cancellationToken);
        if (found.IsFailure)
            return Missing(found.Error);
        var group = found.Value.Summary;
        if (await sender.Send(new SetGroupTagsCommand(Member.Actor, groupId, about.Tags), cancellationToken) is { IsFailure: true } tags)
            return Refused(tags.Error);
        if ((about.Description?.Trim() ?? "") != (group.Description ?? "")
            && await sender.Send(new EditGroupDescriptionCommand(Member.Actor, group.Name, about.Description), cancellationToken) is { IsFailure: true } text)
            return Refused(text.Error);
        if (about.Open != group.Open && await sender.Send(new SetGroupOpenCommand(Member.Actor, groupId, about.Open), cancellationToken) is { IsFailure: true } open)
            return Refused(open.Error);
        return NoContent();
    }

    /// <summary>The group's picture or background.</summary>
    [HttpGet(PicturePath)]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> Picture(ulong guildId, Guid groupId, GroupPicture picture, CancellationToken cancellationToken)
    {
        if ((await sender.Send(new GetGroupDetailQuery(Member.Actor, groupId), cancellationToken)).IsFailure
            || await images.GetAsync(guildId, groupId, picture, cancellationToken) is not { } found)
            return NotFound();
        return Pictures.Show(Response, found);
    }

    /// <summary>The picture is the request's body: PNG, JPEG or WebP, up to 2 MB.</summary>
    [HttpPut(PicturePath)]
    [ApiExplorerSettings(IgnoreApi = true)]
    [RequestSizeLimit(Pictures.MaxBytes)]
    public async Task<IActionResult> SaveImage(ulong guildId, Guid groupId, GroupPicture picture, CancellationToken cancellationToken)
    {
        if (await RefusedToManageAsync(groupId, cancellationToken) is { } refused)
            return refused;
        if (await Pictures.ReadAsync(Request, clock.GetUtcNow(), cancellationToken) is not { } image)
            return Refused(new ErrorDescriptor("Group.Image", "Group_ImageInvalid"));
        await images.SetAsync(guildId, groupId, image, picture, cancellationToken);
        return NoContent();
    }

    [HttpDelete(PicturePath, Name = "removeGroupImage")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveImage(ulong guildId, Guid groupId, GroupPicture picture, CancellationToken cancellationToken)
    {
        if (await RefusedToManageAsync(groupId, cancellationToken) is { } refused)
            return refused;
        await images.SetAsync(guildId, groupId, null, picture, cancellationToken);
        return NoContent();
    }

    [HttpGet("{groupId:guid}/stats", Name = "getGroupStats")]
    public async Task<ActionResult<GroupStatsPages>> Stats(ulong guildId, Guid groupId, [FromQuery, MaxLength(10)] string? season, CancellationToken cancellationToken) =>
        Found(await sender.Send(new GetGroupStatsPagesQuery(Member.Actor, groupId, season), cancellationToken));

    /// <summary>Reads the member's own stats and matches again; everyone's refresh hourly by themselves.</summary>
    [HttpPost("{groupId:guid}/stats/refresh", Name = "refreshMyStats")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RefreshStats(ulong guildId, Guid groupId, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new RefreshMyStatsCommand(UserId, guildId), cancellationToken);
        return result.IsFailure ? Refused(result.Error) : NoContent();
    }

    /// <summary>Looks for ARAM players among the other people of a League of Legends match.</summary>
    [HttpPost("{groupId:guid}/stats/matches/{matchId}/aram", Name = "findAramPlayers")]
    public async Task<ActionResult<AramSearch>> FindAram(ulong guildId, Guid groupId, [MaxLength(40)] string matchId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new FindAramPlayersCommand(UserId, matchId), cancellationToken));

    private ObjectResult Missing(ErrorDescriptor error) => ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, error.Code, Host.Translate(error.Description));

    private ActionResult<T> Found<T>(Result<T> result) => result.IsSuccess ? Ok(result.Value) : Missing(result.Error);

    private ActionResult<GroupSaved> Saved(Result<GroupChange> result) => Answer(result, change => new GroupSaved(change.GroupId, change.RoleSyncFailed));

    /// <summary>Finds the group among those the member may see, then runs one command; every rule is checked again there.</summary>
    private async Task<ActionResult<GroupSaved>> RunAsync(Guid groupId, Func<string, GroupCommand> command, CancellationToken cancellationToken)
    {
        var group = await sender.Send(new GetGroupDetailQuery(Member.Actor, groupId), cancellationToken);
        return group.IsFailure ? Missing(group.Error) : Saved(await sender.Send(command(group.Value.Summary.Name), cancellationToken));
    }

    private async Task<ObjectResult?> RefusedToManageAsync(Guid groupId, CancellationToken cancellationToken)
    {
        var group = await sender.Send(new GetGroupDetailQuery(Member.Actor, groupId), cancellationToken);
        return group.IsFailure ? Missing(group.Error)
            : group.Value.Summary.CanManage ? null : ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status403Forbidden, "not-the-organizer");
    }
}
