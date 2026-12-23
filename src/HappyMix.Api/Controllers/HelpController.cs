using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>What the Help page can't know by itself, and pictures the server finds for every page.</summary>
[Route("api/v1/servers/{guildId}")]
[ServerMember]
public sealed class HelpController : ApiController
{
    [HttpGet("commands", Name = "getCommands")]
    public ActionResult<IReadOnlyList<CommandGroup>> Commands(ulong guildId) => Ok(Host.Commands(Member.Administrator));

    /// <summary>The picture of a Steam game that isn't at the usual address. Browsers keep the answer for a day.</summary>
    [HttpGet("game-pictures/{appId}")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> GamePicture(ulong guildId, string appId, CancellationToken cancellationToken)
    {
        if (await Host.GamePictureAsync(appId, cancellationToken) is not { } url)
            return NotFound();
        Response.Headers.CacheControl = "private, max-age=86400";
        return Redirect(url);
    }
}
