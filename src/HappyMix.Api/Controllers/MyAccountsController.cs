using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Guilds;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Refusal">Why a new link can't be made now, in the reader's language.</param>
public sealed record MyAccounts(ulong PrimaryId, IReadOnlyList<AccountLink> Alternates, IReadOnlyList<PendingLinkRequest> Requests, bool IsPrimary, string? Refusal);

/// <param name="Token">Shown this once; only a hash of it is kept.</param>
public sealed record NewAccountRequest(Guid Id, string Token, DateTimeOffset ExpiresAt);

/// <summary>One's own Discord accounts in this server. The other account approves a link itself, signed in as itself.</summary>
[Route("api/v1/servers/{guildId}/me/accounts")]
[ServerMember]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class MyAccountsController(ISender sender) : ApiController
{
    [HttpGet(Name = "getMyAccounts")]
    public async Task<ActionResult<MyAccounts>> Get(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetLinkedAccountsQuery(guildId, UserId), cancellationToken), view => new MyAccounts(view.PrimaryId, view.Alternates, view.Requests,
            view.ViewerIsPrimary, view.CannotCreateReason is { } reason ? Host.Translate(reason) : null));

    [HttpPost("requests", Name = "createAccountRequest")]
    public async Task<ActionResult<NewAccountRequest>> Create(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new CreateAccountLinkRequestCommand(guildId, UserId), cancellationToken), made => new NewAccountRequest(made.RequestId, made.Token, made.ExpiresAt));

    [HttpDelete("requests/{requestId:guid}", Name = "revokeAccountRequest")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Revoke(ulong guildId, Guid requestId, CancellationToken cancellationToken) =>
        await sender.Send(new RevokeAccountLinkRequestCommand(guildId, UserId, requestId), cancellationToken) is { IsFailure: true } refused ? Refused(refused.Error) : NoContent();

    /// <summary>What unlinking this account would change.</summary>
    [HttpGet("{accountId}/unlink", Name = "previewUnlink")]
    public async Task<ActionResult<UnlinkPreview>> Preview(ulong guildId, ulong accountId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new PreviewUnlinkQuery(guildId, UserId, accountId), cancellationToken));

    [HttpDelete("{accountId}", Name = "unlinkAccount")]
    public async Task<ActionResult<AccountsLinked>> Unlink(ulong guildId, ulong accountId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new UnlinkAccountCommand(guildId, UserId, accountId), cancellationToken), result => new AccountsLinked(result.RoleSyncFailed));
}
