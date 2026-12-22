using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Home;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

public sealed record MemberCardInput([Required, MaxLength(20)] IReadOnlyList<string> Hidden, [MaxLength(500)] string? About, [MaxLength(20)] string? Color);

/// <summary>The mini profile that opens from a member's name, and what everyone lets their own show.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class MemberCardController(ISender sender, ICardPictureStore pictures, TimeProvider clock) : ApiController
{
    [HttpGet("members/{memberId}/card", Name = "getMemberCard")]
    public async Task<ActionResult<MemberCard>> Get(ulong guildId, ulong memberId, CancellationToken cancellationToken) =>
        (await sender.Send(new GetMemberCardQuery(guildId, memberId, UserId, Host.DefaultTimeZone), cancellationToken)).Value is { } card
            ? card : ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-member");

    [HttpPut("card", Name = "saveMyCard")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<MemberCardChoices>> Save(ulong guildId, MemberCardInput card, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveMemberCardCommand(guildId, UserId, new MemberCardChoices(card.Hidden, card.About, card.Color)), cancellationToken));

    /// <summary>The picture on top of someone's mini profile.</summary>
    [HttpGet("members/{memberId}/card/picture")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> Picture(ulong guildId, ulong memberId, CancellationToken cancellationToken) =>
        await pictures.GetAsync(guildId, memberId, cancellationToken) is { } picture ? Pictures.Show(Response, picture) : NotFound();

    /// <summary>The picture is the request's body: PNG, JPEG or WebP, up to 2 MB.</summary>
    [HttpPut("card/picture")]
    [ApiExplorerSettings(IgnoreApi = true)]
    [RequestSizeLimit(Pictures.MaxBytes)]
    public async Task<IActionResult> SavePicture(ulong guildId, CancellationToken cancellationToken)
    {
        if (await Pictures.ReadAsync(Request, clock.GetUtcNow(), cancellationToken) is not { } picture)
            return Refused(new ErrorDescriptor("Card.Picture", "Group_ImageInvalid"));
        await pictures.SetAsync(guildId, UserId, picture, cancellationToken);
        return NoContent();
    }

    [HttpDelete("card/picture", Name = "removeMyCardPicture")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemovePicture(ulong guildId, CancellationToken cancellationToken)
    {
        await pictures.SetAsync(guildId, UserId, null, cancellationToken);
        return NoContent();
    }
}
