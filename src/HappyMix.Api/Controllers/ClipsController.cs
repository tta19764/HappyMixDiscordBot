using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Clips;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Url">Its page on Outplayed.</param>
/// <param name="MessageUrl">The Discord message it was posted in.</param>
/// <param name="Favorite">One of the server's favorites.</param>
/// <param name="Mine">One of the viewer's own favorites.</param>
public sealed record ClipItem(string Id, string Game, string GameName, string? GameImageUrl, ulong AuthorId, DateTimeOffset PostedAt, string Url, string MessageUrl,
    string? VideoUrl, string? ImageUrl, int? LengthSeconds, bool Favorite, bool Mine)
{
    internal static ClipItem Of(ClipEntry entry) => new(entry.Clip.ClipId, entry.Clip.Game, entry.Clip.GameName, entry.GameImageUrl, entry.Clip.AuthorId, entry.Clip.PostedAt,
        entry.Clip.Url, $"https://discord.com/channels/{entry.Clip.GuildId}/{entry.Clip.ChannelId}/{entry.Clip.MessageId}", entry.Clip.VideoUrl, entry.Clip.ImageUrl,
        entry.Clip.LengthSeconds, entry.Favorite, entry.MyFavorite);
}

/// <param name="Total">Clips that fit, on every page.</param>
/// <param name="Scanning">HappyMix is reading older messages for clips now.</param>
public sealed record ClipPage(IReadOnlyList<ClipGame> Games, IReadOnlyList<ClipAuthor> Authors, IReadOnlyList<ClipItem> Clips, int Total, bool HasMore, bool Scanning);

/// <param name="Server">The server's favorites instead of one's own.</param>
public sealed record ClipFavoriteInput(bool Server, bool Favorite);

public sealed record ClipPostInput(ulong ChannelId);

/// <param name="MessageDeleted">False when the Discord message stayed, because HappyMix may not delete it.</param>
public sealed record ClipRemoved(bool MessageDeleted);

/// <summary>The server's Outplayed clips. A member sees those from channels they can open.</summary>
[Route("api/v1/servers/{guildId}/clips")]
[ServerMember]
public sealed class ClipsController(ISender sender, IClipStore clips, IDashboardDiscord discord) : ApiController
{
    /// <summary>One page of clips.</summary>
    /// <param name="guildId">The server.</param>
    /// <param name="view">Whose clips.</param>
    /// <param name="game">The game's part of the link.</param>
    /// <param name="author">Only what this member posted.</param>
    /// <param name="from">The first day, in the server's time zone.</param>
    /// <param name="to">The last day.</param>
    /// <param name="oldest">The oldest first.</param>
    /// <param name="page">From 1.</param>
    /// <param name="cancellationToken">Stops the read.</param>
    [HttpGet("", Name = "getClips")]
    public async Task<ActionResult<ClipPage>> List(ulong guildId, ClipView view, [MaxLength(60)] string? game, ulong? author, DateOnly? from, DateOnly? to, bool oldest,
        [Range(1, 10_000)] int page = 1, CancellationToken cancellationToken = default)
    {
        string name = (await sender.Send(new GetGuildSettingsQuery(guildId), cancellationToken)).Value?.TimeZoneId ?? Host.DefaultTimeZone;
        var zone = LocalTimes.FindZone(name) ?? TimeZoneInfo.Utc;
        DateTimeOffset? Start(DateOnly? day) => day is { } value ? new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(value.ToDateTime(TimeOnly.MinValue), zone)) : null;
        var filter = new ClipFilter(UserId, view, await discord.ClipChannelsAsync(guildId, UserId, cancellationToken), author, Start(from), Start(to?.AddDays(1)), oldest);
        var found = (await sender.Send(new GetClipLibraryQuery(guildId, filter, game, page), cancellationToken)).Value;
        // A page after the last one would answer with the last one again.
        bool past = page > found.PageCount;
        return new ClipPage(found.Games, found.Authors, past ? [] : found.Clips.Select(ClipItem.Of).ToArray(), found.Total, page < found.PageCount,
            discord.ScansClips(guildId));
    }

    /// <summary>One clip, for links to it.</summary>
    [HttpGet("{clipId}", Name = "getClip")]
    public async Task<ActionResult<ClipItem>> One(ulong guildId, [MaxLength(60)] string clipId, CancellationToken cancellationToken) =>
        await clips.FindAsync(guildId, clipId, UserId, cancellationToken) is { } entry && await SeesAsync(guildId, entry.Clip, cancellationToken) ? ClipItem.Of(entry) : NotFound();

    [HttpPut("{clipId}/favorite", Name = "markClip")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<ActionResult> Mark(ulong guildId, [MaxLength(60)] string clipId, ClipFavoriteInput input, CancellationToken cancellationToken)
    {
        if (await VisibleAsync(guildId, clipId, cancellationToken) is null)
            return NotFound();
        await sender.Send(new SetClipFavoriteCommand(guildId, clipId, UserId, input.Server, input.Favorite), cancellationToken);
        return NoContent();
    }

    /// <summary>Channels where both the member and HappyMix may post.</summary>
    [HttpGet("channels", Name = "getClipChannels")]
    public async Task<ActionResult<IReadOnlyList<TextChannel>>> Channels(ulong guildId, CancellationToken cancellationToken) =>
        Ok(await discord.ClipPostChannelsAsync(guildId, UserId, cancellationToken));

    /// <summary>Posts the clip's link in a channel.</summary>
    [HttpPost("{clipId}/posts", Name = "postClip")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Post(ulong guildId, [MaxLength(60)] string clipId, ClipPostInput input, CancellationToken cancellationToken)
    {
        if (await VisibleAsync(guildId, clipId, cancellationToken) is not { } clip)
            return NotFound();
        return await discord.PostClipAsync(clip, input.ChannelId, UserId, cancellationToken) switch
        {
            ClipRepost.Posted => NoContent(),
            ClipRepost.NotAllowed => Refused(new ErrorDescriptor("Clips.NotAllowed", "Clips_RepostDenied")),
            ClipRepost.TooSoon => Refused(new ErrorDescriptor("Clips.TooSoon", "Clips_RepostTooSoon")),
            _ => Refused(new ErrorDescriptor("Clips.Failed", "Clips_RepostFailed"))
        };
    }

    /// <summary>Takes a clip out of the library, with its Discord message.</summary>
    [HttpDelete("{clipId}", Name = "deleteClip")]
    [ServerMember(Administrator = true)]
    public async Task<ActionResult<ClipRemoved>> Delete(ulong guildId, [MaxLength(60)] string clipId, CancellationToken cancellationToken) =>
        (await sender.Send(new RemoveClipCommand(guildId, clipId), cancellationToken)).Value is { } clip
            ? new ClipRemoved(await discord.DeleteClipMessageAsync(clip, cancellationToken)) : NotFound();

    /// <summary>Starts reading older messages for clips; nothing happens while that is running already.</summary>
    [HttpPost("scan", Name = "scanClips")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public ActionResult Scan(ulong guildId)
    {
        discord.StartClipScan(guildId);
        return NoContent();
    }

    private async Task<bool> SeesAsync(ulong guildId, OutplayedClip clip, CancellationToken cancellationToken) =>
        await discord.ClipChannelsAsync(guildId, UserId, cancellationToken) is not { } channels || channels.Contains(clip.ViewChannelId);

    private async Task<OutplayedClip?> VisibleAsync(ulong guildId, string clipId, CancellationToken cancellationToken) =>
        (await sender.Send(new GetClipQuery(guildId, clipId, await discord.ClipChannelsAsync(guildId, UserId, cancellationToken)), cancellationToken)).Value;
}
