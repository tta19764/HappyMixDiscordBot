using HappyMix.Application.Esports;
using HappyMix.Domain.Esports;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The week's matches of one game, for the esports page and its partial.</summary>
/// <summary>A tournament's bracket on the Esports page, with the followed team picked out.</summary>
/// <summary>A bracket to show; with <paramref name="Bets"/> (coins on) its upcoming series take bets.</summary>
public sealed record BracketModel(HappyMix.Application.Abstractions.Esports.EsportsBracket Bracket, long? TeamId, string TimeZone, ulong GuildId = 0,
    EsportsBets? Bets = null);

public sealed record EsportsWeekModel(ulong GuildId, bool IsAdmin, Esport Game, EsportsWeek Week, long? TeamId = null, string? TeamName = null,
    EsportsBets? Bets = null);

/// <summary>Coin bets on the week's series: the server's bets (pools by team), the member's balance and where the form goes.</summary>
public sealed record EsportsBets(ulong Me, long Balance, IReadOnlyList<HappyMix.Application.Abstractions.Coins.CoinBet> All, string Slug)
{
    public IEnumerable<HappyMix.Application.Abstractions.Coins.CoinBet> On(EsportsMatch match) =>
        All.Where(bet => bet.MatchId == match.Id && bet.Game == (int)match.Game);

    public long Pool(EsportsMatch match, long teamId) => On(match).Where(bet => bet.TeamId == teamId).Sum(bet => bet.Amount);

    /// <summary>What I have on each team of the series, my bets added up per team (several bets, either team, are fine).</summary>
    public IReadOnlyList<(long TeamId, string TeamName, long Amount)> Mine(EsportsMatch match) => On(match).Where(bet => bet.UserId == Me)
        .GroupBy(bet => (bet.TeamId, bet.TeamName)).Select(team => (team.Key.TeamId, team.Key.TeamName, team.Sum(bet => bet.Amount))).ToArray();

    /// <summary>The team's coefficient right now, like "×1.85" (a dash while nobody backed it).</summary>
    public string Odds(EsportsMatch match, long teamId) =>
        HappyMix.Application.Coins.CoinRules.FormatOdds(HappyMix.Application.Coins.CoinRules.Odds(On(match), teamId));
}

/// <summary>
/// The esports page of one game: the server's week of followed matches, and for one followed team its last series
/// (maps, rounds or game lengths), its next series and the tournaments it is in.
/// </summary>
public sealed record EsportsPage(ulong GuildId, string GuildName, bool IsAdmin, string Slug, EsportsTeamPage Data, EsportsWeek? Week, string TimeZone)
{
    /// <summary>Coin bets, when the server has coins on.</summary>
    public EsportsBets? Bets { get; init; }

    public BannerModel? Banner { get; init; }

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
        EsportsBets? bets = null;
        if ((await coinStore.GetSettingsAsync(guildId, cancel)).Enabled)
            bets = new EsportsBets(member.Id, await coinStore.BalanceAsync(guildId, member.Id, cancel),
                (await sender.Send(new HappyMix.Application.Coins.GetBetsQuery(guildId), cancel)).Value, chosen.Slug);
        return View("Esports", new EsportsPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, chosen.Slug, data, week,
            (await GetGuildZoneAsync(guildId, cancel)).Id)
        {
            Bets = bets,
            Banner = TempData["EsportsBetMessage"] is string message ? new BannerModel(TempData["EsportsBetKind"] as string ?? "success", message) : null
        });
    }
}
