using System.Globalization;
using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Home;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

public sealed record MemberCardInput([Required, MaxLength(20)] IReadOnlyList<string> Hidden, [MaxLength(500)] string? About, [MaxLength(20)] string? Color,
    [MaxLength(20)] string? Color2 = null, bool Full = false, bool DiscordBanner = false, MemberCardPlace? Place = null, [MaxLength(40)] string? Scene = null,
    MemberCardLayout? Layout = null, MemberCardLayout? Wide = null);

/// <summary>The mini profile that opens from a member's name, and what everyone lets their own show.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class MemberCardController(ISender sender, ICardPictureStore pictures, ILookStore looks, TimeProvider clock) : ApiController
{
    [HttpGet("members/{memberId}/card", Name = "getMemberCard")]
    public async Task<ActionResult<MemberCard>> Get(ulong guildId, ulong memberId, CancellationToken cancellationToken) =>
        (await sender.Send(new GetMemberCardQuery(guildId, memberId, UserId, Host.DefaultTimeZone), cancellationToken)).Value is { } card
            ? card : ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-member");

    [HttpPut("card", Name = "saveMyCard")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<MemberCardChoices>> Save(ulong guildId, MemberCardInput card, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveMemberCardCommand(guildId, UserId, new MemberCardChoices(card.Hidden, card.About, card.Color, card.Color2, card.Full,
            card.DiscordBanner, card.Place, card.Scene, card.Layout, card.Wide)), cancellationToken));

    /// <summary>The picture on top of someone's mini profile.</summary>
    [HttpGet("members/{memberId}/card/picture")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> Picture(ulong guildId, ulong memberId, CancellationToken cancellationToken) =>
        await pictures.GetAsync(guildId, memberId, cancellationToken) is { } picture ? Pictures.Show(Response, picture) : NotFound();

    /// <summary>The picture is the request's body: PNG, JPEG or WebP up to 2 MB, or a moving one as large as the server allows.</summary>
    [HttpPut("card/picture")]
    [ApiExplorerSettings(IgnoreApi = true)]
    [RequestSizeLimit(Pictures.MaxMovingBytes)]
    public async Task<IActionResult> SavePicture(ulong guildId, CancellationToken cancellationToken)
    {
        if (await Pictures.ReadAsync(Request, clock.GetUtcNow(), cancellationToken, gif: true) is not { } picture)
            return Refused(new ErrorDescriptor("Card.Picture", "Group_ImageInvalid"));
        if (Pictures.Moves(picture.Data))
        {
            var settings = await looks.GetSettingsAsync(guildId, cancellationToken);
            if (!settings.MovingPictures)
                return Refused(new ErrorDescriptor("Card.MovingOff", "App_Card_MovingOff"));
            if (picture.Data.Length > settings.PictureMegabytes * 1024 * 1024)
                return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status422UnprocessableEntity, "Card.TooLarge",
                    string.Format(CultureInfo.CurrentCulture, Host.Translate("App_Card_TooLarge"), settings.PictureMegabytes));
        }
        else if (picture.Data.Length > Pictures.MaxBytes)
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

    /// <summary>An administrator takes away someone's picture or banner.</summary>
    [HttpDelete("members/{memberId}/card/picture", Name = "removeMemberPicture")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemoveOf(ulong guildId, ulong memberId, CancellationToken cancellationToken)
    {
        await sender.Send(new RemoveMemberPictureCommand(guildId, memberId), cancellationToken);
        return NoContent();
    }
}
