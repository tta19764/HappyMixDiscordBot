using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Home;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

public sealed record BackgroundName([Required, MaxLength(BackgroundLimits.MaxName)] string Name);

/// <summary>Backgrounds for profiles, added by administrators.</summary>
[Route("api/v1/servers/{guildId}/backgrounds")]
[ServerMember]
public sealed class BackgroundsController(ISender sender, IServerBackgroundStore store, TimeProvider clock) : ApiController
{
    [HttpGet(Name = "getBackgrounds")]
    public async Task<ActionResult<BackgroundsPage>> Get(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetBackgroundsQuery(guildId), cancellationToken));

    [HttpGet("{id:guid}/picture")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public async Task<IActionResult> Picture(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        await store.GetAsync(guildId, id, cancellationToken) is { } picture ? Pictures.Show(Response, picture) : NotFound();

    /// <summary>The picture is the request's body: PNG, JPEG, WebP or GIF.</summary>
    [HttpPost]
    [ServerMember(Administrator = true)]
    [ApiExplorerSettings(IgnoreApi = true)]
    [RequestSizeLimit(Pictures.MaxMovingBytes)]
    public async Task<ActionResult<ServerBackground>> Add(ulong guildId, [FromQuery] string? name, CancellationToken cancellationToken) =>
        await Pictures.ReadAsync(Request, clock.GetUtcNow(), cancellationToken, gif: true) is { } picture
            ? Answer(await sender.Send(new AddBackgroundCommand(guildId, name ?? "", picture), cancellationToken))
            : Refused(new ErrorDescriptor("Backgrounds.Picture", "Group_ImageInvalid"));

    [HttpPut("{id:guid}", Name = "renameBackground")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Rename(ulong guildId, Guid id, BackgroundName input, CancellationToken cancellationToken) =>
        await sender.Send(new RenameBackgroundCommand(guildId, id, input.Name), cancellationToken) is { IsFailure: true } failed ? Refused(failed.Error) : NoContent();

    [HttpDelete("{id:guid}", Name = "removeBackground")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Remove(ulong guildId, Guid id, CancellationToken cancellationToken)
    {
        await sender.Send(new RemoveBackgroundCommand(guildId, id), cancellationToken);
        return NoContent();
    }
}
