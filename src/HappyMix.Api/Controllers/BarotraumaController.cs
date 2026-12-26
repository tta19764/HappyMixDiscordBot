using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Barotrauma;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Jobs">The favorite first; nothing leaves the crew.</param>
public sealed record MyJobs([Required] IReadOnlyList<CrewJob> Jobs);

/// <param name="DeleteUnused">Also deletes roles HappyMix made that no job has any more.</param>
public sealed record CrewRolesInput([Required] IReadOnlyList<CrewRoleWish> Jobs, bool DeleteUnused);

/// <summary>Barotrauma: who plays which job, and the Discord roles of the jobs.</summary>
[Route("api/v1/servers/{guildId}/barotrauma")]
[ServerMember]
[Tags("Barotrauma")]
public sealed class BarotraumaController(ISender sender) : ApiController
{
    [HttpGet("crew", Name = "getCrew")]
    public async Task<ActionResult<CrewPage>> Crew(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetCrewQuery(guildId, UserId), cancellationToken));

    /// <summary>Says which jobs the reader plays. The role of the first one is given in Discord when the server has roles for jobs.</summary>
    [HttpPut("crew/me", Name = "setMyJobs")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<CrewRoleResult>> SetJobs(ulong guildId, MyJobs input, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SetMyJobsCommand(guildId, UserId, input.Jobs), cancellationToken));

    [HttpGet("crew/roles", Name = "getCrewRoles")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<CrewRolesPage>> Roles(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetCrewRolesQuery(guildId, UserId), cancellationToken));

    [HttpPut("crew/roles", Name = "saveCrewRoles")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SaveRoles(ulong guildId, CrewRolesInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SaveCrewRolesCommand(guildId, UserId, input.Jobs, input.DeleteUnused), cancellationToken));

    private IActionResult Done(Result result) => result.IsFailure ? Refused(result.Error) : NoContent();
}
