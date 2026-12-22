using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Guilds;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Weekly">For a weekday with different hours: whose to keep.</param>
/// <param name="Windows">For overlapping dates, by the other account's entry: whose to keep.</param>
/// <param name="Acknowledge">The main account will also organize the other account's groups.</param>
public sealed record LinkAccounts(ulong PrimaryId, ulong AlternateId, IReadOnlyDictionary<DayOfWeek, ScheduleChoice>? Weekly = null,
    IReadOnlyDictionary<Guid, ScheduleChoice>? Windows = null, bool Acknowledge = false);

/// <param name="RolesFailed">The link is saved, but Discord's group roles couldn't be updated.</param>
public sealed record AccountsLinked(bool RolesFailed);

/// <summary>Discord accounts of one person, linked by an administrator.</summary>
[Route("api/v1/servers/{guildId}/account-links")]
[ServerMember(Administrator = true)]
public sealed class AccountLinksController(ISender sender) : ApiController
{
    [HttpGet(Name = "getAccountLinks")]
    public async Task<ActionResult<LinkedAccountFamily[]>> Get(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetServerAccountLinksQuery(guildId, UserId), cancellationToken));

    /// <summary>What linking these two accounts would change, and what has to be chosen first.</summary>
    [HttpGet("preview", Name = "previewAccountLink")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<LinkPreview>> Preview(ulong guildId, ulong primaryId, ulong alternateId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new PreviewAdminAccountLinkQuery(guildId, UserId, primaryId, alternateId), cancellationToken));

    [HttpPost(Name = "linkAccounts")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<AccountsLinked>> Link(ulong guildId, LinkAccounts input, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new AdminLinkAccountsCommand(guildId, UserId, input.PrimaryId, input.AlternateId, new LinkResolutions(
            input.Weekly ?? new Dictionary<DayOfWeek, ScheduleChoice>(), input.Windows ?? new Dictionary<Guid, ScheduleChoice>(), input.Acknowledge)), cancellationToken),
            result => new AccountsLinked(result.RoleSyncFailed));
}
