using System.ComponentModel.DataAnnotations;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Coins;
using HappyMix.Application.Settings;
using HappyMix.Application.Soundpad;
using HappyMix.Domain.Abstractions;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Settings">Every setting, in the order it is shown.</param>
/// <param name="Channels">Channels HappyMix can post in.</param>
/// <param name="DefaultChannel">Where announcements go while no channel is chosen; null when that channel isn't in this server.</param>
public sealed record SettingsPage(IReadOnlyList<ServerSetting> Settings, IReadOnlyList<TextChannel> Channels, IReadOnlyList<ServerRole> Roles, string? DefaultChannel,
    IReadOnlyList<ShopRole> Shop, IReadOnlyList<SoundpadBan> SoundpadBans);

public sealed record SoundpadBanInput([StringLength(200)] string? Reason = null);

/// <param name="PricePerHour">0 takes the role out of the shop; running rentals end at their next hour.</param>
public sealed record ShopPrice([Range(0, CoinRules.MaxPrice)] int PricePerHour);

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
        var shop = (await sender.Send(new GetShopQuery(guildId), cancellationToken)).Value;
        var bans = (await sender.Send(new GetSoundpadBansQuery(guildId), cancellationToken)).Value;
        return Answer(await sender.Send(new GetServerSettingsQuery(guildId, Host.DefaultTimeZone), cancellationToken),
            settings => new SettingsPage(settings, places.Channels, places.Roles, places.DefaultChannel, shop, bans));
    }

    /// <summary>Saves the changed settings. A value that isn't allowed is named in the problem's type, like "setting:coins.voice".</summary>
    [HttpPatch(Name = "saveSettings")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<SettingsPage>> Save(ulong guildId, SettingsChange change, CancellationToken cancellationToken)
    {
        var places = await discord.PlacesAsync(guildId, cancellationToken);
        var shop = (await sender.Send(new GetShopQuery(guildId), cancellationToken)).Value;
        var bans = (await sender.Send(new GetSoundpadBansQuery(guildId), cancellationToken)).Value;
        return Answer(await sender.Send(new SaveServerSettingsCommand(guildId, UserId, Host.DefaultTimeZone, change.Changes,
                places.Channels.Select(channel => channel.Id).ToArray(), places.Roles.Select(role => role.Id).ToArray()), cancellationToken),
            settings => new SettingsPage(settings, places.Channels, places.Roles, places.DefaultChannel, shop, bans));
    }
    /// <summary>Puts a role in the shop or changes its price. A role HappyMix can't give can only be taken out.</summary>
    [HttpPut("shop/{roleId}", Name = "setShopRole")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SetShopRole(ulong guildId, ulong roleId, ShopPrice price, CancellationToken cancellationToken)
    {
        if (price.PricePerHour > 0 && !(await discord.PlacesAsync(guildId, cancellationToken)).Roles.Any(role => role.Id == roleId && role.CanGive))
            return Refused(new ErrorDescriptor("Coins.CantGive", "App_Cfg_ShopCant"));
        await sender.Send(new SetShopRoleCommand(guildId, roleId, price.PricePerHour), cancellationToken);
        return NoContent();
    }
    [HttpPut("soundpad/bans/{userId}", Name = "banFromSoundpad")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Ban(ulong guildId, ulong userId, SoundpadBanInput input, CancellationToken cancellationToken)
    {
        if (!(await discord.PeopleAsync(guildId, cancellationToken)).TryGetValue(userId, out var person) || !person.InServer)
            return Refused(new ErrorDescriptor("Soundpad.Nobody", "App_Cfg_BanNobody"));
        await sender.Send(new BanFromSoundpadCommand(guildId, userId, UserId, input.Reason), cancellationToken);
        return NoContent();
    }

    [HttpDelete("soundpad/bans/{userId}", Name = "allowSoundpad")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Allow(ulong guildId, ulong userId, CancellationToken cancellationToken)
    {
        await sender.Send(new UnbanFromSoundpadCommand(guildId, userId), cancellationToken);
        return NoContent();
    }
}
