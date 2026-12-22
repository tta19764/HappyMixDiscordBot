using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Guilds;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Bot.Web;

/// <summary>Group pictures: people who manage a group set one; anyone who can see the group sees it.</summary>
public sealed partial class DashboardController
{
    private const int MaxGroupImageBytes = 2 * 1024 * 1024;

    private IGroupImageStore groupImages => HttpContext.RequestServices.GetRequiredService<IGroupImageStore>();

    /// <summary>The picture's address; it changes when the picture does, so browsers can keep it long.</summary>
    public static string GroupImageUrl(ulong guildId, Guid groupId, DateTimeOffset at) =>
        $"/groups/{guildId}/{groupId}/image?v={at.ToUnixTimeSeconds()}";

    [HttpPost("/groups/{guildId}/{groupId:guid}/image")]
    [RequestSizeLimit(MaxGroupImageBytes + 64 * 1024)]
    public async Task<IActionResult> SaveGroupImage(ulong guildId, Guid groupId, IFormFile? image, bool remove, [FromServices] IGroupImageStore images)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, _, _))
            return NotMember();
        var detail = await sender.Send(new GetGroupDetailQuery(actor, groupId), HttpContext.RequestAborted);
        if (detail.IsFailure)
            return GroupNotFound(guildId);
        if (!detail.Value.Summary.CanManage)
            return Forbid();
        string back = $"/groups/{guildId}/{groupId}#settings";
        if (remove)
        {
            await images.SetAsync(guildId, groupId, null, cancellationToken: HttpContext.RequestAborted);
            TempData["GroupBannerTitle"] = text["Group_ImageRemoved"].Value;
            return Redirect(back);
        }
        byte[]? data = null;
        if (image is { Length: > 0 and <= MaxGroupImageBytes } && ImageNameAllowed(image.FileName))
        {
            using var buffer = new MemoryStream();
            await image.CopyToAsync(buffer, HttpContext.RequestAborted);
            data = buffer.ToArray();
        }
        if (data is null || ImageType(data) is not { } type)
        {
            TempData["GroupBannerTitle"] = text["Group_ImageInvalid"].Value;
            TempData["GroupBannerKind"] = "error";
            return Redirect(back);
        }
        await images.SetAsync(guildId, groupId, new GroupImage(type, data, clock.UtcNow), cancellationToken: HttpContext.RequestAborted);
        TempData["GroupBannerTitle"] = text["Group_ImageSaved"].Value;
        return Redirect(back);
    }

    [HttpGet("/groups/{guildId}/{groupId:guid}/image")]
    public async Task<IActionResult> GroupImageFile(ulong guildId, Guid groupId, [FromServices] IGroupImageStore images)
    {
        if (await GetGroupActorAsync(guildId) is not ({ } actor, _, _))
            return NotMember();
        if ((await sender.Send(new GetGroupDetailQuery(actor, groupId), HttpContext.RequestAborted)).IsFailure
            || await images.GetAsync(guildId, groupId, cancellationToken: HttpContext.RequestAborted) is not { } picture)
            return NotFound();
        Response.Headers.CacheControl = "private, max-age=31536000, immutable";
        return File(picture.Data, picture.ContentType);
    }
}
