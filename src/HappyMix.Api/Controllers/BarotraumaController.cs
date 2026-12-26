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

/// <param name="Text">Links to mods and collections, numbers, or a list saved by the game.</param>
public sealed record ModsInput([Required, MaxLength(ModRules.MostText)] string Text);

public sealed record ModOrder([Required] IReadOnlyList<string> ModIds);

/// <param name="For">Null takes the vote back.</param>
public sealed record ModVoteInput(bool? For);

/// <summary>Which mods the reader has on their computer. Those not named stay as they are.</summary>
public sealed record MyModsInput([Required] IReadOnlyList<string> Have, [Required] IReadOnlyList<string> HaveNot);

public sealed record ModNoteInput([Required, MaxLength(ModRules.MostNote)] string Text);

/// <param name="Link">Null forgets the collection.</param>
public sealed record ModCollectionInput([MaxLength(300)] string? Link);

/// <summary>Barotrauma: who plays which job, the Discord roles of the jobs, and shared lists of mods.</summary>
[Route("api/v1/servers/{guildId}/barotrauma")]
[ServerMember]
[Tags("Barotrauma")]
public sealed class BarotraumaController(ISender sender) : ApiController
{
    /// <summary>Jobs, talents, items, afflictions, creatures and submarines, in all three languages.</summary>
    [HttpGet("wiki", Name = "getBarotraumaWiki")]
    public ActionResult<WikiData> Wiki(ulong guildId) => Ok(WikiDatabase.Data);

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

    /// <summary>The server's list of mods, or a group's with groupId, in load order. For members of the group only.</summary>
    [HttpGet("mods", Name = "getMods")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ModsPage>> Mods(ulong guildId, [FromQuery] Guid? groupId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetModsQuery(Member.Actor, groupId), cancellationToken));

    /// <summary>The list in the game's own format, for its ModLists folder.</summary>
    [HttpGet("mods/file", Name = "getModFile")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ModFile>> ModFile(ulong guildId, [FromQuery] Guid? groupId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetModFileQuery(Member.Actor, groupId), cancellationToken));

    [HttpPost("mods", Name = "addMods")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<ModsAdded>> AddMods(ulong guildId, [FromQuery] Guid? groupId, ModsInput input, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new AddModsCommand(Member.Actor, groupId, input.Text), cancellationToken));

    [HttpDelete("mods/{modId}", Name = "removeMod")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> RemoveMod(ulong guildId, string modId, [FromQuery] Guid? groupId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveModCommand(Member.Actor, groupId, modId), cancellationToken));

    [HttpPut("mods/order", Name = "orderMods")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> OrderMods(ulong guildId, [FromQuery] Guid? groupId, ModOrder input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new OrderModsCommand(Member.Actor, groupId, input.ModIds), cancellationToken));

    [HttpPut("mods/{modId}/vote", Name = "voteMod")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> VoteMod(ulong guildId, string modId, [FromQuery] Guid? groupId, ModVoteInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new VoteModCommand(Member.Actor, groupId, modId, input.For), cancellationToken));

    [HttpPut("mods/mine", Name = "setMyMods")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SetMyMods(ulong guildId, MyModsInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetMyModsCommand(Member.Actor, input.Have, input.HaveNot), cancellationToken));

    [HttpPost("mods/{modId}/notes", Name = "addModNote")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> AddNote(ulong guildId, string modId, [FromQuery] Guid? groupId, ModNoteInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new AddModNoteCommand(Member.Actor, groupId, modId, input.Text), cancellationToken));

    [HttpDelete("mods/notes/{noteId:guid}", Name = "removeModNote")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> RemoveNote(ulong guildId, Guid noteId, [FromQuery] Guid? groupId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveModNoteCommand(Member.Actor, groupId, noteId), cancellationToken));

    [HttpPut("mods/collection", Name = "setModCollection")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SetCollection(ulong guildId, [FromQuery] Guid? groupId, ModCollectionInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetModCollectionCommand(Member.Actor, groupId, input.Link), cancellationToken));

    private IActionResult Done(Result result) => result.IsFailure ? Refused(result.Error) : NoContent();
}
