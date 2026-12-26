using HappyMix.Application.Hearthstone;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>A patch in the list; its cards are asked for on their own.</summary>
public sealed record BattlegroundsPatchRow(int Build, DateTimeOffset At, int Added, int Removed, int Changed);

/// <summary>Every card of Hearthstone Battlegrounds that can be offered now, in English, Russian and our own Ukrainian.</summary>
/// <param name="Build">The game build the cards are from; none until they were read for the first time.</param>
/// <param name="At">When the build came out.</param>
/// <param name="CheckedAt">When the source last answered; none right after a restart.</param>
/// <param name="Failed">The source doesn't answer, so the cards may be old.</param>
/// <param name="Patches">The last builds that changed cards, the newest first.</param>
public sealed record BattlegroundsPage(int? Build, DateTimeOffset? At, DateTimeOffset? CheckedAt, bool Failed, IReadOnlyList<BattlegroundsCard> Cards, IReadOnlyList<BattlegroundsPatchRow> Patches);

/// <summary>Hearthstone Battlegrounds: the card pool and what patches changed in it.</summary>
[Route("api/v1/servers/{guildId}/games/battlegrounds")]
[ServerMember]
public sealed class BattlegroundsController(BattlegroundsBook book, IBattlegroundsPictures pictures) : ApiController
{
    [HttpGet(Name = "getBattlegrounds")]
    public async Task<ActionResult<BattlegroundsPage>> Cards(ulong guildId, CancellationToken cancellationToken)
    {
        var state = await book.GetAsync(cancellationToken);
        return Ok(new BattlegroundsPage(state.Pool?.Build, state.Pool?.At, state.CheckedAt, state.Failed, state.Pool?.Cards ?? [],
            state.Patches.Select(patch => new BattlegroundsPatchRow(patch.Build, patch.At, patch.Changes.Count(change => change.Before is null),
                patch.Changes.Count(change => change.After is null), patch.Changes.Count(change => change is { Before: not null, After: not null }))).ToArray()));
    }

    [HttpGet("patches/{build:int}", Name = "getBattlegroundsPatch")]
    public async Task<ActionResult<BattlegroundsPatch>> Patch(ulong guildId, int build, CancellationToken cancellationToken) =>
        (await book.GetAsync(cancellationToken)).Patches.FirstOrDefault(patch => patch.Build == build) is { } found ? Ok(found) : NotFound();

    /// <summary>A picture of a card we know. Browsers keep it for a day.</summary>
    [HttpGet("pictures/{cardId}/{look}")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> Picture(ulong guildId, string cardId, BattlegroundsLook look, [FromQuery] bool large, CancellationToken cancellationToken)
    {
        var state = await book.GetAsync(cancellationToken);
        bool known = state.Pool is { } pool && (pool.Cards.Any(card => card.Id == cardId) || state.Patches.Any(patch => patch.Changes.Any(change => change.Before?.Id == cardId)));
        if (!known || await pictures.GetAsync(cardId, look, large, state.Patches is [var last, ..] ? last.At : state.Pool!.At, cancellationToken) is not { } picture)
            return NotFound();
        Response.Headers.CacheControl = "private, max-age=86400";
        return File(picture, picture is [0x89, ..] ? "image/png" : "image/webp");
    }
}
