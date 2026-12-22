using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Home;
using HappyMix.Application.Polls;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>Null <see cref="Order"/> goes back to the default. <see cref="Hidden"/> has blocks and items like yours:coins.</summary>
public sealed record HomeLayoutInput([MaxLength(50)] IReadOnlyList<string>? Order, [MaxLength(50)] IReadOnlyList<string>? Hidden,
    bool SlidersMove = true);

public sealed record EventAnswer([Required] bool? Going);

/// <summary>The chosen options; none takes the vote back.</summary>
public sealed record VoteAnswer([Required, MaxLength(50)] IReadOnlyList<int> Positions);

public sealed record JoinRequestAnswer([Required] bool? Approve);

/// <summary>The Home page: one address per block, so a slow one doesn't hold up the others, and the answers given there.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class HomeController(ISender sender, IDashboardDiscord discord) : ApiController
{
    [HttpGet("home/layout", Name = "getHomeLayout")]
    public async Task<ActionResult<HomeLayout>> Layout(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeLayoutQuery(guildId, UserId), cancellationToken));

    [HttpPut("home/layout", Name = "saveHomeLayout")]
    public async Task<ActionResult<HomeLayout>> SaveLayout(ulong guildId, HomeLayoutInput layout, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveHomeLayoutCommand(guildId, UserId, layout.Order, layout.Hidden, layout.SlidersMove, ForServer: false), cancellationToken));

    /// <summary>What members see until they arrange Home themselves.</summary>
    [HttpPut("home/layout/default", Name = "saveDefaultHomeLayout")]
    [ServerMember(Administrator = true)]
    public async Task<ActionResult<HomeLayout>> SaveDefaultLayout(ulong guildId, HomeLayoutInput layout, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveHomeLayoutCommand(guildId, UserId, layout.Order, layout.Hidden, layout.SlidersMove, ForServer: true), cancellationToken));

    [HttpGet("home/yours", Name = "getHomeYours")]
    public async Task<ActionResult<HomeYours>> Yours(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeYoursQuery(guildId, UserId, Host.DefaultTimeZone,
            CultureInfo.CurrentUICulture.TwoLetterISOLanguageName is "uk" or "ru" ? CultureInfo.CurrentUICulture.TwoLetterISOLanguageName : "en"), cancellationToken));

    [HttpGet("home/needs", Name = "getHomeNeeds")]
    public async Task<ActionResult<HomeNeeds>> Needs(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeNeedsQuery(Member.Actor), cancellationToken));

    [HttpGet("home/happening", Name = "getHomeHappening")]
    public async Task<ActionResult<HomeHappening>> Happening(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeHappeningQuery(Member.Actor, Host.DefaultTimeZone), cancellationToken));

    [HttpGet("home/next", Name = "getHomeNext")]
    public async Task<ActionResult<HomeNext>> Next(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeNextQuery(Member.Actor, Host.DefaultTimeZone), cancellationToken));

    [HttpGet("home/groups", Name = "getHomeGroups")]
    public async Task<ActionResult<IReadOnlyList<HomeGroupCard>>> Groups(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeGroupsQuery(Member.Actor), cancellationToken));

    [HttpGet("home/week", Name = "getHomeWeek")]
    public async Task<ActionResult<IReadOnlyList<HomeWeekBoard>>> Week(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeWeekQuery(guildId, UserId, Host.DefaultTimeZone), cancellationToken));

    [HttpGet("home/voice", Name = "getHomeVoice")]
    public async Task<ActionResult<IReadOnlyList<HomeVoiceRoom>>> Voice(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeVoiceQuery(guildId, UserId), cancellationToken));

    [HttpGet("home/free", Name = "getHomeFree")]
    public async Task<ActionResult<HomeFree>> Free(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeFreeQuery(guildId, UserId, Host.DefaultTimeZone), cancellationToken));

    [HttpGet("home/clips", Name = "getHomeClips")]
    public async Task<ActionResult<IReadOnlyList<HomeClip>>> Clips(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetHomeClipsQuery(guildId, UserId), cancellationToken));

    /// <summary>Answers one date of an event; the other dates of a repeating event stay open.</summary>
    [HttpPut("events/{eventId:guid}/dates/{date}/answer", Name = "answerEvent")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> AnswerEvent(ulong guildId, Guid eventId, DateOnly date, EventAnswer answer, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new RespondToEventCommand(guildId, UserId, eventId, date, answer.Going!.Value), cancellationToken);
        return result.IsSuccess ? NoContent() : Refused(result.Error);
    }

    [HttpPut("votes/{pollId:guid}/answer", Name = "answerVote")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<HomeVote>> AnswerVote(ulong guildId, Guid pollId, VoteAnswer answer, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new VotePollCommand(Member.Actor, pollId, answer.Positions), cancellationToken);
        if (result.IsSuccess)
            await discord.RefreshPollMessageAsync(guildId, pollId, cancellationToken);
        return Answer(result, poll => HomeVote.From(poll, null, UserId) with { Mine = answer.Positions });
    }

    [HttpPut("groups/{groupId:guid}/requests/{memberId}", Name = "answerJoinRequest")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> AnswerJoinRequest(ulong guildId, Guid groupId, ulong memberId, JoinRequestAnswer answer, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new ResolveJoinRequestCommand(Member.Actor, groupId, memberId, answer.Approve!.Value), cancellationToken);
        return result.IsSuccess ? NoContent() : Refused(result.Error);
    }
}
