using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Activity;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="WasTemporary">Was temporary before and came back.</param>
public sealed record WaitingNewcomer(ulong UserId, string Name, string? AvatarUrl, DateTimeOffset JoinedAt, bool InVoice, bool WasTemporary);

/// <summary>Guest: stays until they've been in voice and left. Leaving: goes when they leave voice. Failed: couldn't be removed.</summary>
public enum TemporaryState { Guest, Leaving, Failed, Removed, Left }

public sealed record TemporaryMember(ulong UserId, string Name, string? AvatarUrl, TemporaryState State, DateTimeOffset? DecidedAt, ulong? DecidedBy, DateTimeOffset? GoneAt, string? Error);

/// <param name="MaxUses">0 for no limit.</param>
public sealed record GuestInvite(string Url, ulong ChannelId, DateTimeOffset? ExpiresAt, int Uses, int MaxUses);

/// <param name="Members">Everyone else who stays, by id.</param>
public sealed record MembershipBoard(bool QueueOn, bool CanKick, bool CanInvite, IReadOnlyList<InviteChannel> Channels, IReadOnlyList<WaitingNewcomer> Queue,
    IReadOnlyList<RegularMark> Regulars, IReadOnlyList<ulong> Members, IReadOnlyList<TemporaryMember> Temporary, IReadOnlyList<GuestInvite> Invites);

public sealed record NewcomerChoice(NewcomerDecision Decision);

public sealed record NewcomerResult(NewcomerOutcome Outcome);

public sealed record RegularChoice(bool Regular);

/// <param name="Uses">1, 5, 10, or 0 for no limit.</param>
/// <param name="Hours">1, 24 or 168.</param>
public sealed record GuestInviteInput(ulong ChannelId, [AllowedValues(0, 1, 5, 10)] int Uses, [AllowedValues(1, 24, 168)] int Hours);

/// <summary>Who joined and waits for a decision, the server's regulars, and temporary guests.</summary>
[Route("api/v1/servers/{guildId}/membership")]
[ServerMember(Administrator = true)]
public sealed class MembershipController(ISender sender, IDashboardDiscord discord, IServerAdministration administration, INewcomerStore newcomers, IClock clock) : ApiController
{
    [HttpGet(Name = "getMembership")]
    public async Task<ActionResult<MembershipBoard>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var desk = await administration.NewcomerDeskAsync(guildId, cancellationToken);
        var all = await newcomers.ListAsync(guildId, cancellationToken);
        var people = await discord.PeopleAsync(guildId, cancellationToken);
        var pending = all.Where(item => item.Status == NewcomerStatus.Pending).OrderBy(item => item.JoinedAt).ToArray();
        var waiting = pending.Select(item => item.UserId).ToHashSet();
        var invites = (await newcomers.InvitesAsync(guildId, cancellationToken)).Where(invite => !invite.Expired(clock.UtcNow)).Select(Show).ToArray();
        return Answer(await sender.Send(new GetMembershipQuery(guildId), cancellationToken), membership =>
        {
            var staying = people.Values.Where(person => person is { InServer: true, IsBot: false } && !membership.Temporary.Contains(person.Id) && !waiting.Contains(person.Id))
                .Select(person => person.Id).ToArray();
            return new MembershipBoard(desk.QueueOn, desk.CanKick, desk.CanInvite, desk.Channels,
                pending.Select(item => new WaitingNewcomer(item.UserId, item.Name, item.AvatarUrl, item.JoinedAt, desk.InVoice.Contains(item.UserId), item.WasTemporary)).ToArray(),
                staying.Where(membership.IsRegular).Select(id => membership.Regulars[id]).ToArray(), staying.Where(id => !membership.IsRegular(id)).ToArray(),
                all.Where(item => item.Status == NewcomerStatus.Temporary).OrderBy(item => item.RemovedAt is null ? 0 : 1).ThenByDescending(item => item.DecidedAt)
                    .Select(item => new TemporaryMember(item.UserId, item.Name, item.AvatarUrl, State(item), item.DecidedAt, item.DecidedBy, item.RemovedAt, item.Error)).ToArray(),
                invites);
        });
    }

    /// <summary>Keeps a newcomer, makes them temporary, or removes a temporary member now.</summary>
    [HttpPost("newcomers/{memberId}", Name = "decideNewcomer")]
    public async Task<ActionResult<NewcomerResult>> Decide(ulong guildId, ulong memberId, NewcomerChoice input, CancellationToken cancellationToken) =>
        new NewcomerResult(await administration.DecideAsync(guildId, memberId, UserId, input.Decision, cancellationToken));

    /// <summary>Marks a member as a regular, or takes the mark away.</summary>
    [HttpPut("regulars/{memberId}", Name = "setRegular")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SetRegular(ulong guildId, ulong memberId, RegularChoice input, CancellationToken cancellationToken)
    {
        if ((await discord.PeopleAsync(guildId, cancellationToken)).GetValueOrDefault(memberId) is not { InServer: true, IsBot: false })
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-member");
        bool changed = (await sender.Send(new SetRegularCommand(guildId, memberId, input.Regular, UserId), cancellationToken)).Value;
        // Asking for what already is so is fine; a temporary member can't be a regular.
        return changed || !input.Regular || (await newcomers.GetAsync(guildId, memberId, cancellationToken))?.Status != NewcomerStatus.Temporary
            ? NoContent() : Refused(new ErrorDescriptor("Membership.Temporary", "App_Mbr_TemporaryNow"));
    }

    /// <summary>Makes a link whose guests are temporary at once.</summary>
    [HttpPost("invites", Name = "inviteGuests")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<GuestInvite>> Invite(ulong guildId, GuestInviteInput input, CancellationToken cancellationToken)
    {
        var (invite, problem) = await administration.InviteGuestsAsync(guildId, UserId, input.ChannelId, input.Uses, input.Hours, cancellationToken);
        return invite is null ? Refused(new ErrorDescriptor("Membership.Invite", problem!)) : Show(invite);
    }

    private static GuestInvite Show(TemporaryInvite invite) => new(invite.Url, invite.ChannelId, invite.ExpiresAt, invite.Uses, invite.MaxUses);

    private static TemporaryState State(Newcomer item) => item.RemovedAt is not null ? item.LeftThemself ? TemporaryState.Left : TemporaryState.Removed
        : item.Error is not null ? TemporaryState.Failed : item.WaitForVoice ? TemporaryState.Guest : TemporaryState.Leaving;
}
