using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Watch;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

public sealed record WatchSeason(int Number, int Episodes);

/// <param name="Season">With <paramref name="Episode"/>, the next episode to watch.</param>
/// <param name="StoppedAt">Where the group stopped inside it, like 12:30.</param>
/// <param name="Done">Episodes watched across all seasons, out of <paramref name="Total"/>, when the catalog knows them.</param>
/// <param name="Source">With <paramref name="ExternalId"/>, the title in its catalog; null for one typed by hand.</param>
/// <param name="NoticeOff">No notice about new episodes.</param>
/// <param name="NoticeAt">The time of the notice, like 18:00; null for the time the episode comes out.</param>
/// <param name="CanNotify">New episodes are known for this title.</param>
public sealed record WatchTitle(Guid Id, string Kind, string Title, string? Url, string? ImageUrl, int? Year, string? Summary, IReadOnlyList<string> Genres, double? Rating,
    WatchStatus Status, int Season, int Episode, string? StoppedAt, IReadOnlyList<WatchSeason> Seasons, int? Done, int? Total, ulong AddedBy, DateTimeOffset? FinishedAt,
    bool NoticeOff, int NoticeDelay, string? NoticeAt, bool CanNotify, string? Source, string? ExternalId);

public sealed record GroupWatchlist(bool CanManage, bool SupportsFilms, IReadOnlyList<WatchTitle> Titles);

/// <param name="Source">With <paramref name="ExternalId"/>, a title picked from a search; otherwise a <paramref name="Url"/> or just a <paramref name="Title"/>.</param>
public sealed record NewWatchTitle([Required, MaxLength(20)] string Kind, [MaxLength(20)] string? Source, [MaxLength(50)] string? ExternalId, [MaxLength(500)] string? Url, [MaxLength(200)] string? Title);

/// <summary>Null keeps what is saved.</summary>
/// <param name="Next">Marks the current episode (or the film) watched.</param>
/// <param name="StoppedAt">Like 12:30; empty clears it.</param>
/// <param name="Notice">When the group hears about new episodes.</param>
public sealed record WatchTitleChange(WatchStatus? Status, int? Season, int? Episode, [MaxLength(20)] string? StoppedAt, bool Next, WatchNotice? Notice);

public sealed record WatchNotice(bool Off, [Range(0, WatchNotify.MaxDelayDays)] int Delay, [MaxLength(5)] string? At);

/// <summary>A group's watchlist.</summary>
[Route("api/v1/servers/{guildId}/groups/{groupId:guid}/watchlist")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class GroupWatchlistController(ISender sender) : ApiController
{
    [HttpGet(Name = "getGroupWatchlist")]
    public Task<ActionResult<GroupWatchlist>> Get(ulong guildId, Guid groupId, CancellationToken cancellationToken) => BoardAsync(groupId, cancellationToken);

    [HttpPost(Name = "addWatchTitle")]
    public async Task<ActionResult<GroupWatchlist>> Add(ulong guildId, Guid groupId, NewWatchTitle title, CancellationToken cancellationToken)
    {
        var reference = title is { Source: { Length: > 0 } source, ExternalId: { Length: > 0 } id } ? new MediaRef(source, id) : null;
        return await AfterAsync(await sender.Send(new AddWatchItemCommand(Member.Actor, groupId, title.Kind, reference, title.Url, title.Title), cancellationToken), groupId, cancellationToken);
    }

    [HttpPut("{titleId:guid}", Name = "updateWatchTitle")]
    public async Task<ActionResult<GroupWatchlist>> Update(ulong guildId, Guid groupId, Guid titleId, WatchTitleChange change, CancellationToken cancellationToken)
    {
        // The notice first: it can be refused for its time, and then nothing else changes.
        if (change.Notice is { } notice && await sender.Send(new SetWatchNotifyCommand(Member.Actor, groupId, titleId, notice.Off, notice.Delay, notice.At), cancellationToken) is { IsFailure: true } refused)
            return Refused(refused.Error);
        return await AfterAsync(await sender.Send(new UpdateWatchItemCommand(Member.Actor, groupId, titleId, change.Status, change.Season, change.Episode, change.StoppedAt, change.Next), cancellationToken),
            groupId, cancellationToken);
    }

    [HttpDelete("{titleId:guid}", Name = "removeWatchTitle")]
    public async Task<ActionResult<GroupWatchlist>> Remove(ulong guildId, Guid groupId, Guid titleId, CancellationToken cancellationToken) =>
        await AfterAsync(await sender.Send(new RemoveWatchItemCommand(Member.Actor, groupId, titleId), cancellationToken), groupId, cancellationToken);

    private async Task<ActionResult<GroupWatchlist>> AfterAsync<T>(Result<T> result, Guid groupId, CancellationToken cancellationToken) =>
        result.IsFailure ? Refused(result.Error) : await BoardAsync(groupId, cancellationToken);

    private async Task<ActionResult<GroupWatchlist>> BoardAsync(Guid groupId, CancellationToken cancellationToken)
    {
        var board = await sender.Send(new GetWatchlistQuery(Member.Actor, groupId), cancellationToken);
        if (board.IsFailure)
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, board.Error.Code, Host.Translate(board.Error.Description));
        return new GroupWatchlist(board.Value.CanEdit, board.Value.SupportsFilms, board.Value.Entries.Select(entry =>
        {
            var (item, media) = entry;
            var notify = board.Value.NotifyOf(item.Id);
            return new WatchTitle(item.Id, item.Kind, item.Title, item.Url, item.ImageUrl ?? media?.ImageUrl, media?.Year, media?.Summary, media?.Genres ?? [], media?.Rating, item.Status, item.Season,
                item.Episode, item.PositionSeconds is { } at ? WatchKinds.FormatPosition(at) : null, entry.Seasons.Select(season => new WatchSeason(season.Number, season.Episodes)).ToArray(),
                entry.EpisodesSeen, media?.EpisodeCount, item.AddedBy, item.FinishedAt, notify.Off, notify.DelayDays, EpisodeNotices.FormatAt(notify.AtMinute),
                item.Source is not null && WatchKinds.HasEpisodes(item.Kind), item.Source, item.ExternalId);
        }).ToArray());
    }
}
