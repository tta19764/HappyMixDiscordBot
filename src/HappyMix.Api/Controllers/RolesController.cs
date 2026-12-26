using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Roles;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Color">Like #a1b2c3; null for none.</param>
/// <param name="Rights">Keys from the page's catalog.</param>
/// <param name="Set">The set of rights it follows.</param>
/// <param name="Look">One of the page's looks, "none", or null for the usual one.</param>
public sealed record RoleInput([Required, StringLength(100)] string Name, [MaxLength(7)] string? Color, bool Hoisted, bool Mentionable, [Required, MaxLength(60)] IReadOnlyList<string> Rights,
    RoleShown Shown, [MaxLength(40)] string? Set = null, [MaxLength(20)] string? Look = null);

/// <param name="Set">The key of a ready set or the id of a saved one; null for the one the role follows.</param>
public sealed record SetInput([MaxLength(40)] string? Set);

/// <summary>The role that was saved.</summary>
public sealed record SavedRole(ulong Id);

/// <param name="Add">Members who get the role, or roles the member gets.</param>
public sealed record RoleChangesInput([Required, MaxLength(100)] IReadOnlyList<ulong> Add, [Required, MaxLength(100)] IReadOnlyList<ulong> Remove);

/// <param name="Into">The role that stays.</param>
public sealed record MergeInput(ulong Into);

/// <param name="Before">The order the list had when it was opened: every role but the one of everybody, highest first.</param>
/// <param name="Order">The same roles in the wanted order.</param>
public sealed record RoleOrderInput([Required, MaxLength(1000)] IReadOnlyList<ulong> Before, [Required, MaxLength(1000)] IReadOnlyList<ulong> Order);

public sealed record RightsInput([Required, MaxLength(60)] IReadOnlyList<string> Rights);

public sealed record AdviceInput([Required, StringLength(4000)] string Key, bool Dismissed);

public sealed record PresetInput([Required, StringLength(40)] string Name, [Required, MaxLength(60)] IReadOnlyList<string> Rights);

/// <summary>Discord roles and rights: who has what, changing it, and advice about roles that aren't needed.</summary>
[Route("api/v1/servers/{guildId}/roles")]
[ServerMember(Administrator = true)]
[ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
public sealed class RolesController(ISender sender) : ApiController
{
    [HttpGet(Name = "getRoles")]
    public async Task<ActionResult<RolesPage>> Get(ulong guildId, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new GetRolesPageQuery(guildId, UserId), cancellationToken));

    [HttpPost(Name = "createRole")]
    public Task<ActionResult<SavedRole>> Create(ulong guildId, RoleInput role, CancellationToken cancellationToken) => SaveAsync(guildId, null, role, cancellationToken);

    [HttpPut("{roleId}", Name = "saveRole")]
    public Task<ActionResult<SavedRole>> Save(ulong guildId, ulong roleId, RoleInput role, CancellationToken cancellationToken) => SaveAsync(guildId, roleId, role, cancellationToken);

    [HttpDelete("{roleId}", Name = "deleteRole")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(ulong guildId, ulong roleId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new DeleteRoleCommand(guildId, UserId, roleId), cancellationToken));

    /// <summary>Everybody with the role gets the other one, then the role is deleted.</summary>
    [HttpPost("{roleId}/merge", Name = "mergeRole")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Merge(ulong guildId, ulong roleId, MergeInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new MergeRolesCommand(guildId, UserId, roleId, input.Into), cancellationToken));

    /// <summary>Gives the role exactly the rights of a set and makes it follow that set.</summary>
    [HttpPut("{roleId}/set", Name = "resetRole")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Reset(ulong guildId, ulong roleId, SetInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new ResetRoleCommand(guildId, UserId, roleId, input.Set), cancellationToken));

    /// <summary>Moves a label right below the administrators' roles in Discord.</summary>
    [HttpPost("{roleId}/raise", Name = "raiseLabel")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Raise(ulong guildId, ulong roleId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RaiseLabelCommand(guildId, UserId, roleId), cancellationToken));

    /// <summary>Whether the roles can stand in this order without changing what anybody may do; nothing is changed yet.</summary>
    [HttpPost("order/preview", Name = "previewRoleOrder")]
    public async Task<ActionResult<RoleOrderCheck>> PreviewOrder(ulong guildId, RoleOrderInput input, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new CheckRoleOrderQuery(guildId, UserId, input.Before, input.Order), cancellationToken));

    /// <summary>Puts the roles in this order in Discord. Refused when somebody would get or lose power over others.</summary>
    [HttpPut("order", Name = "setRoleOrder")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SetOrder(ulong guildId, RoleOrderInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetRoleOrderCommand(guildId, UserId, input.Before, input.Order), cancellationToken));

    [HttpPut("{roleId}/people", Name = "setRolePeople")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> People(ulong guildId, ulong roleId, RoleChangesInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetRolePeopleCommand(guildId, UserId, roleId, input.Add, input.Remove), cancellationToken));

    [HttpPut("people/{memberId}", Name = "setPersonRoles")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Person(ulong guildId, ulong memberId, RoleChangesInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetPersonRolesCommand(guildId, UserId, memberId, input.Add, input.Remove), cancellationToken));

    /// <summary>What giving someone exactly these rights would change; nothing is changed yet.</summary>
    [HttpPost("people/{memberId}/rights/preview", Name = "previewRights")]
    public async Task<ActionResult<RightsPreview>> Preview(ulong guildId, ulong memberId, RightsInput input, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new PreviewRightsQuery(guildId, UserId, memberId, input.Rights), cancellationToken));

    [HttpPut("people/{memberId}/rights", Name = "setPersonRights")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Rights(ulong guildId, ulong memberId, RightsInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SetPersonRightsCommand(guildId, UserId, memberId, input.Rights), cancellationToken));

    [HttpPut("advice", Name = "dismissRoleAdvice")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Advice(ulong guildId, AdviceInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new DismissRoleAdviceCommand(guildId, input.Key, input.Dismissed), cancellationToken));

    /// <summary>Saves a set of rights; the same name again replaces it.</summary>
    [HttpPost("presets", Name = "saveRolePreset")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SavePreset(ulong guildId, PresetInput input, CancellationToken cancellationToken) =>
        Done(await sender.Send(new SaveRolePresetCommand(guildId, input.Name, input.Rights), cancellationToken));

    [HttpDelete("presets/{presetId:guid}", Name = "removeRolePreset")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemovePreset(ulong guildId, Guid presetId, CancellationToken cancellationToken) =>
        Done(await sender.Send(new RemoveRolePresetCommand(guildId, presetId), cancellationToken));

    private async Task<ActionResult<SavedRole>> SaveAsync(ulong guildId, ulong? roleId, RoleInput role, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SaveRoleCommand(guildId, UserId, roleId, role.Name, role.Color, role.Hoisted, role.Mentionable, role.Rights, role.Shown, role.Set, role.Look), cancellationToken),
            id => new SavedRole(id));

    private IActionResult Done(Result result) => result.IsSuccess ? NoContent() : Refused(result.Error);
}
