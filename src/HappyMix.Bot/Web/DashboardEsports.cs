using HappyMix.Application.Esports;
using HappyMix.Domain.Esports;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The week's matches of one game, for the esports page and its partial.</summary>
/// <summary>A tournament's bracket on the Esports page, with the followed team picked out.</summary>
public sealed record BracketModel(HappyMix.Application.Abstractions.Esports.EsportsBracket Bracket, long? TeamId, string TimeZone);

public sealed record EsportsWeekModel(ulong GuildId, bool IsAdmin, Esport Game, EsportsWeek Week, long? TeamId = null, string? TeamName = null);

/// <summary>
/// The esports page of one game: the server's week of followed matches, and for one followed team its last series
/// (maps, rounds or game lengths), its next series and the tournaments it is in.
/// </summary>
public sealed record EsportsPage(ulong GuildId, string GuildName, bool IsAdmin, string Slug, EsportsTeamPage Data, EsportsWeek? Week, string TimeZone)
{
    public Esport Game => Data.Game;
    public string Url => $"/esports/{GuildId}/{Slug}";

    /// <summary>The games with an esports page, by their address.</summary>
    public static readonly (string Slug, Esport Game)[] Games = [("cs2", Esport.CounterStrike2), ("dota-2", Esport.Dota2)];
}

public sealed partial class DashboardController
{
    [HttpGet("/esports/{guildId}")]
    public IActionResult EsportsHome(ulong guildId) => Redirect($"/esports/{guildId}/{EsportsPage.Games[0].Slug}");

    [HttpGet("/esports/{guildId}/{game}")]
    public async Task<IActionResult> EsportsGame(ulong guildId, string game, long? team)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (EsportsPage.Games.FirstOrDefault(item => item.Slug == game) is not { Slug: not null } chosen)
            return NotFound();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var data = (await sender.Send(new GetEsportsTeamPageQuery(guildId, chosen.Game, team), cancel)).Value;
        var week = (await sender.Send(new GetEsportsWeekQuery(guildId, options.Value.TimeZoneId), cancel)).Value;
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Esports", new EsportsPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, chosen.Slug, data, week,
            (await GetGuildZoneAsync(guildId, cancel)).Id));
    }
}
