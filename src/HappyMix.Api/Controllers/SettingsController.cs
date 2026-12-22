using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Settings;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Settings">Every setting, in the order it is shown.</param>
/// <param name="Channels">Channels HappyMix can post in.</param>
/// <param name="DefaultChannel">Where announcements go while no channel is chosen; null when that channel isn't in this server.</param>
public sealed record SettingsPage(IReadOnlyList<ServerSetting> Settings, IReadOnlyList<TextChannel> Channels, IReadOnlyList<ServerRole> Roles, string? DefaultChannel);

/// <param name="Changes">Setting key to its new value. All are saved, or none.</param>
public sealed record SettingsChange([Required] IReadOnlyDictionary<string, string> Changes);

/// <summary>The server's settings, for its administrators.</summary>
[Route("api/v1/servers/{guildId}/settings")]
[ServerMember(Administrator = true)]
public sealed class SettingsController(ISender sender, IDashboardDiscord discord) : ApiController
{
    [HttpGet(Name = "getSettings")]
    public async Task<ActionResult<SettingsPage>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var places = await discord.PlacesAsync(guildId, cancellationToken);
        return Answer(await sender.Send(new GetServerSettingsQuery(guildId, Host.DefaultTimeZone), cancellationToken),
            settings => new SettingsPage(settings, places.Channels, places.Roles, places.DefaultChannel));
    }

    /// <summary>Saves the changed settings. A value that isn't allowed is named in the problem's type, like "setting:coins.voice".</summary>
    [HttpPatch(Name = "saveSettings")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<SettingsPage>> Save(ulong guildId, SettingsChange change, CancellationToken cancellationToken)
    {
        var places = await discord.PlacesAsync(guildId, cancellationToken);
        return Answer(await sender.Send(new SaveServerSettingsCommand(guildId, UserId, Host.DefaultTimeZone, change.Changes,
                places.Channels.Select(channel => channel.Id).ToArray(), places.Roles.Select(role => role.Id).ToArray()), cancellationToken),
            settings => new SettingsPage(settings, places.Channels, places.Roles, places.DefaultChannel));
    }
}
