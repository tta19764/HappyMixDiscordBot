using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Polls;
using HappyMix.Application.Home;
using HappyMix.Application.Plan;
using HappyMix.Application.Polls;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>The chosen options; none takes the vote back.</summary>
public sealed record VoteAnswer([Required, MaxLength(50)] IReadOnlyList<int> Positions);

/// <summary>How many extra votes the member wants in all.</summary>
public sealed record ExtraVotes([Range(1, 50)] int Extra);

/// <summary>What the "Start a vote" form offers for a group, or for the server without one.</summary>
/// <param name="GroupChannel">Where a group's vote is posted in Discord, if anywhere.</param>
/// <param name="Channels">Where a server vote can be posted.</param>
public sealed record VoteForm(IReadOnlyList<PollSuggestion> Suggestions, IReadOnlyList<PollSuggestion> Games, TextChannel? GroupChannel,
    IReadOnlyList<TextChannel> Channels);

/// <summary>A new vote: an ordinary one, or about one game with fixed answers (buy, play).</summary>
/// <param name="GroupId">The group that votes; without one the server's <paramref name="Everyone"/> or the chosen <paramref name="People"/> do.</param>
/// <param name="PostToGroupChannel">Also posts a group's vote in the group's Discord channel.</param>
public sealed record NewVote([Required] Guid? RequestId, PollPurpose Purpose, Guid? GroupId, bool Everyone, [MaxLength(PollRules.MaxAudience)] IReadOnlyList<ulong>? People,
    [MaxLength(500)] string? Question, [MaxLength(PollRules.MaxOptions)] IReadOnlyList<string>? Options, [MaxLength(300)] string? Game,
    bool Multiple, bool CoinVotes, [Range(10, 20160)] int Minutes, ulong? ChannelId, bool PostToGroupChannel);

public sealed record VoteStarted(Guid PollId);

/// <summary>A game, film, series or anime from the public catalogs.</summary>
public sealed record MediaMatch(string Title, string Kind, int? Year, string? Url, string? ImageUrl, string Source, string ExternalId);

/// <summary>The Votes page: running and finished votes, voting, and starting one.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class VotesController(ISender sender, IDashboardDiscord discord, IMediaCatalog catalog) : ApiController
{
    [HttpGet("votes", Name = "getVotes")]
    public async Task<ActionResult<PlanVotes>> List(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetPlanVotesQuery(Member.Actor), cancellationToken));

    [HttpGet("votes/form", Name = "getVoteForm")]
    public async Task<ActionResult<VoteForm>> Form(ulong guildId, Guid? groupId, CancellationToken cancellationToken)
    {
        var board = await sender.Send(new GetPollBoardQuery(Member.Actor, groupId), cancellationToken);
        if (board.IsFailure)
            return Refused(board.Error);
        return new VoteForm(board.Value.Suggestions, board.Value.BuyGames,
            groupId is { } group ? await discord.GroupVoteChannelAsync(guildId, group, cancellationToken) : null,
            groupId is null ? await discord.VoteChannelsAsync(guildId, UserId, cancellationToken) : []);
    }

    /// <param name="guildId">The server.</param>
    /// <param name="kind">game, series, film or anime.</param>
    /// <param name="text">What to look for.</param>
    /// <param name="cancellationToken">Stops the search.</param>
    [HttpGet("media", Name = "findMedia")]
    public async Task<ActionResult<IReadOnlyList<MediaMatch>>> FindMedia(ulong guildId, [MaxLength(20)] string? kind, [MaxLength(100)] string? text,
        CancellationToken cancellationToken) => string.IsNullOrWhiteSpace(text) ? Ok(Array.Empty<MediaMatch>())
            : Ok((await catalog.SearchAsync(kind ?? "game", text.Trim(), cancellationToken))
                .Select(item => new MediaMatch(item.Title, item.Kind, item.Year, item.Url, item.ImageUrl, item.Source, item.ExternalId)).ToArray());

    [HttpPost("votes", Name = "startVote")]
    public async Task<ActionResult<VoteStarted>> Start(ulong guildId, NewVote input, CancellationToken cancellationToken)
    {
        ulong? channel = input switch
        {
            { GroupId: { } group, PostToGroupChannel: true } => (await discord.GroupVoteChannelAsync(guildId, group, cancellationToken))?.Id,
            { GroupId: null, ChannelId: { } picked } => (await discord.VoteChannelsAsync(guildId, UserId, cancellationToken)).FirstOrDefault(item => item.Id == picked)?.Id,
            _ => null
        };
        var duration = TimeSpan.FromMinutes(input.Minutes);
        var people = input.People ?? [];
        var result = input.Purpose switch
        {
            PollPurpose.Choice => await sender.Send(new CreatePollCommand(Member.Actor, input.GroupId, input.Question ?? "", input.Options ?? [], input.Multiple,
                duration, people, input.Everyone, input.RequestId!.Value, channel, input.CoinVotes), cancellationToken),
            PollPurpose.Buy or PollPurpose.Play => await sender.Send(new CreateBuyVoteCommand(Member.Actor, input.GroupId, input.Game ?? "",
                Host.Translate(input.Purpose == PollPurpose.Play ? "Play_Question" : "Buy_Question"), duration, input.RequestId!.Value, channel, people,
                input.Everyone, input.Purpose), cancellationToken),
            _ => null
        };
        if (result is null)
            return ValidationProblem();
        if (result.IsSuccess)
            await discord.RefreshPollMessageAsync(guildId, result.Value, cancellationToken);
        return Answer(result, id => new VoteStarted(id));
    }

    [HttpPut("votes/{pollId:guid}/answer", Name = "answerVote")]
    public async Task<ActionResult<HomeVote>> AnswerVote(ulong guildId, Guid pollId, VoteAnswer answer, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new VotePollCommand(Member.Actor, pollId, answer.Positions), cancellationToken);
        if (result.IsSuccess)
            await discord.RefreshPollMessageAsync(guildId, pollId, cancellationToken);
        return Answer(result, poll => HomeVote.From(poll, null, UserId) with { Mine = answer.Positions });
    }

    /// <summary>Buys extra votes in a coin vote; they count for whatever the member chooses.</summary>
    [HttpPut("votes/{pollId:guid}/extra", Name = "buyExtraVotes")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> BuyExtra(ulong guildId, Guid pollId, ExtraVotes input, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new BoostPollVoteCommand(Member.Actor, pollId, input.Extra), cancellationToken);
        if (result.IsFailure)
            return Refused(result.Error);
        await discord.RefreshPollMessageAsync(guildId, pollId, cancellationToken);
        return NoContent();
    }

    [HttpPost("votes/{pollId:guid}/end", Name = "endVote")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> End(ulong guildId, Guid pollId, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new ClosePollCommand(Member.Actor, pollId), cancellationToken);
        if (result.IsFailure)
            return Refused(result.Error);
        await discord.RefreshPollMessageAsync(guildId, pollId, cancellationToken);
        return NoContent();
    }
}
