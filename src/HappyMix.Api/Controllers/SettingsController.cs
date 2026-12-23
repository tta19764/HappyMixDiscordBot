using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Coins;
using HappyMix.Application.Esports;
using HappyMix.Application.Roles;
using HappyMix.Application.Settings;
using HappyMix.Application.Soundpad;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Settings">Every setting, in the order it is shown.</param>
/// <param name="Channels">Channels HappyMix can post in.</param>
/// <param name="Teams">Names and pictures of the teams in the settings; one that couldn't be looked up is left out.</param>
/// <param name="DefaultChannel">Where announcements go while no channel is chosen; null when that channel isn't in this server.</param>
public sealed record SettingsPage(IReadOnlyList<ServerSetting> Settings, IReadOnlyList<TextChannel> Channels, IReadOnlyList<ServerRole> Roles, string? DefaultChannel,
    IReadOnlyList<ShopRole> Shop, IReadOnlyList<SoundpadBan> SoundpadBans, IReadOnlyList<EsportsTeam> Teams);

public sealed record SoundpadBanInput([StringLength(200)] string? Reason = null);

/// <param name="PricePerHour">0 takes the role out of the shop; running rentals end at their next hour.</param>
public sealed record ShopPrice([Range(0, CoinRules.MaxPrice)] int PricePerHour);

/// <param name="Changes">Setting key to its new value. All are saved, or none.</param>
public sealed record SettingsChange([Required] IReadOnlyDictionary<string, string> Changes);

/// <summary>The server's settings, for its administrators.</summary>
[Route("api/v1/servers/{guildId}/settings")]
[ServerMember(Administrator = true)]
public sealed class SettingsController(ISender sender, IDashboardDiscord discord, EsportsSetup setup) : ApiController
{
    [HttpGet(Name = "getSettings")]
    public async Task<ActionResult<SettingsPage>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        var places = await discord.PlacesAsync(guildId, cancellationToken);
        return await PageAsync(guildId, places, await sender.Send(new GetServerSettingsQuery(guildId, Host.DefaultTimeZone), cancellationToken), cancellationToken);
    }

    /// <summary>Saves the changed settings. A value that isn't allowed is named in the problem's type, like "setting:coins.voice".</summary>
    [HttpPatch(Name = "saveSettings")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<SettingsPage>> Save(ulong guildId, SettingsChange change, CancellationToken cancellationToken)
    {
        var places = await discord.PlacesAsync(guildId, cancellationToken);
        return await PageAsync(guildId, places, await SaveAsync(guildId, places, change.Changes, cancellationToken), cancellationToken);
    }

    /// <summary>Teams whose name fits, best first.</summary>
    /// <param name="guildId">The server.</param>
    /// <param name="game">cs2 or dota2.</param>
    /// <param name="text">Part of a name, at least two letters.</param>
    /// <param name="cancellationToken">Stops the search.</param>
    [HttpGet("{game:regex(^(cs2|dota2)$)}/teams", Name = "findTeams")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<IReadOnlyList<EsportsTeam>>> FindTeams(ulong guildId, string game, [MaxLength(60)] string? text, CancellationToken cancellationToken) =>
        Answer(await sender.Send(new SearchEsportsTeamsQuery(game == "cs2" ? Esport.CounterStrike2 : Esport.Dota2, text ?? ""), cancellationToken),
            teams => (IReadOnlyList<EsportsTeam>)teams.Take(10).ToArray());

    /// <summary>Gives a game its own announcement channel, made in Discord when there is none with the name yet.</summary>
    [HttpPost("{game:regex(^(cs2|dota2)$)}/channel", Name = "createGameChannel")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<TextChannel>> CreateChannel(ulong guildId, string game, CancellationToken cancellationToken)
    {
        if (await discord.CreateChannelAsync(guildId, game + "-announcements", cancellationToken) is not { } channel)
            return Refused(new ErrorDescriptor("Settings.Channel", "App_Cfg_ChannelFailed"));
        var places = await discord.PlacesAsync(guildId, cancellationToken);
        // A channel made a moment ago may not be in the live list yet.
        return Answer(await SaveAsync(guildId, places with { Channels = [.. places.Channels, channel] },
            new Dictionary<string, string> { [game + ".channel"] = channel.Id.ToString(CultureInfo.InvariantCulture) }, cancellationToken), _ => channel);
    }

    /// <summary>Posts this week's matches now, with the saved settings. Answers how many posts went out.</summary>
    [HttpPost("esports/week", Name = "postEsportsWeek")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<int>> PostWeek(ulong guildId, CancellationToken cancellationToken) =>
        await sender.Send(new PostEsportsWeekNowCommand(guildId, Host.DefaultTimeZone, setup.Community.LanguageCode), cancellationToken) is { IsSuccess: true } posted
            ? posted.Value : Refused(new ErrorDescriptor("Settings.Week", "Esports_WeekProblem"));

    /// <summary>Puts a role in the shop or changes its price. A role HappyMix can't give can only be taken out.</summary>
    [HttpPut("shop/{roleId}", Name = "setShopRole")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SetShopRole(ulong guildId, ulong roleId, ShopPrice price, CancellationToken cancellationToken)
    {
        if (price.PricePerHour > 0 && !(await discord.PlacesAsync(guildId, cancellationToken)).Roles.Any(role => role.Id == roleId && role.CanGive))
            return Refused(new ErrorDescriptor("Coins.CantGive", "App_Cfg_ShopCant"));
        // Paid roles only decorate. One that is in the shop already may still change its price or leave.
        if (price.PricePerHour > 0 && (await sender.Send(new GetRolesPageQuery(guildId, UserId), cancellationToken)) is { IsSuccess: true } roles
            && roles.Value.Roles.FirstOrDefault(role => role.Id == roleId) is { } wanted && wanted.Uses.All(use => use.Kind != RoleUseKind.Shop))
        {
            if (!RoleBook.Sells(wanted.Kind))
                return Refused(new ErrorDescriptor("Roles.NotForSale", "Roles_NotForSale"));
            if (wanted.Extra.Count > 0)
                return Refused(new ErrorDescriptor("Roles.LabelOnly", "Roles_LabelOnly"));
        }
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

    private Task<Result<IReadOnlyList<ServerSetting>>> SaveAsync(ulong guildId, ServerPlaces places, IReadOnlyDictionary<string, string> changes, CancellationToken cancellationToken) =>
        sender.Send(new SaveServerSettingsCommand(guildId, UserId, Host.DefaultTimeZone, changes,
            places.Channels.Select(channel => channel.Id).ToArray(), places.Roles.Select(role => role.Id).ToArray()), cancellationToken);

    private async Task<ActionResult<SettingsPage>> PageAsync(ulong guildId, ServerPlaces places, Result<IReadOnlyList<ServerSetting>> settings, CancellationToken cancellationToken)
    {
        if (settings.IsFailure)
            return Refused(settings.Error);
        var shop = (await sender.Send(new GetShopQuery(guildId), cancellationToken)).Value;
        var bans = (await sender.Send(new GetSoundpadBansQuery(guildId), cancellationToken)).Value;
        long[] teams = settings.Value.Where(setting => setting.Kind == SettingKind.Teams).SelectMany(setting => $"{setting.Value},{setting.Inherited}".Split(','))
            .Select(item => long.TryParse(item, NumberStyles.None, CultureInfo.InvariantCulture, out long id) ? id : 0).Where(id => id > 0).Distinct().ToArray();
        return new SettingsPage(settings.Value, places.Channels, places.Roles, places.DefaultChannel, shop, bans,
            (await sender.Send(new GetEsportsTeamsQuery(teams), cancellationToken)).Value);
    }
}
