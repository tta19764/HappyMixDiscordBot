using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Clips;
using HappyMix.Application.Coins;
using HappyMix.Application.Inventory;
using HappyMix.Application.Live;
using HappyMix.Application.Settings;
using HappyMix.Application.Stats;
using MediatR;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="Every">Minutes between runs; <paramref name="Usual"/> when nothing was changed.</param>
/// <param name="Min">How often it may run at most, in minutes between runs.</param>
public sealed record Job(string Name, int Every, int Usual, int Min, int Max, DateTimeOffset? Previous, DateTimeOffset? Next, bool Running);

/// <param name="Minutes">Null for the usual interval.</param>
public sealed record JobInterval(int? Minutes);

/// <param name="Count">Everything waiting; the list holds the first ones.</param>
/// <param name="PerRun">How many are done in one run of the job.</param>
public sealed record WaitingPrices(int Count, int PerRun, IReadOnlyList<WaitingPrice> First);

public sealed record WaitingPrice(string Name, InventoryGame Game, PriceReason Reason, DateTimeOffset? CheckedAt);

public sealed record WaitingInventories(int Count, int PerRun, IReadOnlyList<WaitingInventory> First);

public sealed record WaitingInventory(ulong UserId, string SteamId, InventoryGame Game, InventoryStatus? Status, DateTimeOffset? CheckedAt);

/// <summary>Bets on one series, paid out when it ends.</summary>
public sealed record WaitingSeries(long MatchId, string Name, DateTimeOffset? BeginAt, int Bets, int People, long Staked);

/// <param name="RefreshMinutes">Minutes between runs of the job that reads inventories and prices.</param>
/// <param name="Priced">Items with a price so far.</param>
public sealed record BotQueues(int RefreshMinutes, int Priced, WaitingPrices Prices, WaitingInventories Inventories, IReadOnlyList<WaitingSeries> Bets);

/// <summary>A limit the bot keeps to. Texts for it are named after the key.</summary>
/// <param name="Minutes">The value is a time in minutes, not a count.</param>
/// <param name="Also">A second value its explanation mentions, in the same way.</param>
public sealed record BotLimit(string Key, int Value, bool Minutes, int? Also = null, bool AlsoMinutes = false);

public sealed record ServerName(ulong Id, string Name);

/// <param name="Servers">Servers that can be chosen, by name.</param>
/// <param name="Channels">Channels on the server that gets the release posts.</param>
public sealed record BotSettingsPage(IReadOnlyList<ServerSetting> Settings, IReadOnlyList<ServerName> Servers, IReadOnlyList<TextChannel> Channels);

/// <summary>The whole bot, for its owners: settings, jobs, queues and limits.</summary>
[Route("api/v1/servers/{guildId}/bot")]
[ServerMember]
[BotOwner]
public sealed class BotController(ISender sender, IDashboardDiscord discord, IJobSchedule schedule, ICoinStore coins) : ApiController
{
    private const int Shown = 100;

    [HttpGet("settings", Name = "getBotSettings")]
    public async Task<ActionResult<BotSettingsPage>> Settings(ulong guildId, CancellationToken cancellationToken)
    {
        var servers = await ServersAsync(cancellationToken);
        var settings = (await sender.Send(new GetBotSettingsQuery(servers.Select(server => server.Id).ToArray()), cancellationToken)).Value;
        return await PageAsync(settings, servers, cancellationToken);
    }

    /// <summary>Saves the changed settings. A value that isn't allowed is named in the problem's code, like "setting:logs.days".</summary>
    [HttpPatch("settings", Name = "saveBotSettings")]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<BotSettingsPage>> Save(ulong guildId, SettingsChange change, CancellationToken cancellationToken)
    {
        var servers = await ServersAsync(cancellationToken);
        ulong[] ids = servers.Select(server => server.Id).ToArray();
        string server = change.Changes.GetValueOrDefault("releases.server") ?? ReleaseServer((await sender.Send(new GetBotSettingsQuery(ids), cancellationToken)).Value);
        var saved = await sender.Send(new SaveBotSettingsCommand(UserId, change.Changes, ids, (await ChannelsAsync(server, servers, cancellationToken)).Select(channel => channel.Id).ToArray()), cancellationToken);
        return saved.IsSuccess ? await PageAsync(saved.Value, servers, cancellationToken) : Refused(saved.Error);
    }

    [HttpGet("jobs", Name = "getJobs")]
    public async Task<ActionResult<IReadOnlyList<Job>>> Jobs(ulong guildId, CancellationToken cancellationToken) =>
        Ok((await schedule.ListAsync(cancellationToken)).Select(state => BotJobs.Find(state.Name) is { } job
            ? new Job(job.Name, state.Every, job.Every, job.Min, job.Max, state.Previous, state.Next, state.Running) : null).OfType<Job>().ToArray());

    /// <summary>Runs a job now; its schedule stays.</summary>
    [HttpPost("jobs/{name}/run", Name = "runJob")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Run(ulong guildId, string name, CancellationToken cancellationToken) =>
        await schedule.RunAsync(name, cancellationToken) ? NoContent() : ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status404NotFound, "no-such-job");

    /// <summary>How often a job runs.</summary>
    [HttpPut("jobs/{name}", Name = "setJobInterval")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> SetInterval(ulong guildId, string name, JobInterval input, CancellationToken cancellationToken) =>
        await sender.Send(new SetJobIntervalCommand(UserId, name, input.Minutes), cancellationToken) is { IsFailure: true } failed ? Refused(failed.Error) : NoContent();

    [HttpGet("queues", Name = "getQueues")]
    public async Task<ActionResult<BotQueues>> Queues(ulong guildId, CancellationToken cancellationToken)
    {
        var plan = (await sender.Send(new GetRefreshPlanQuery(UserId, CultureInfo.CurrentUICulture.TwoLetterISOLanguageName), cancellationToken)).Value;
        int every = (await schedule.ListAsync(cancellationToken)).FirstOrDefault(job => job.Name == "steam-inventory")?.Every ?? 10;
        return new BotQueues(every, plan.Priced,
            new(plan.Prices.Count, plan.PricesPerRun, plan.Prices.Take(Shown).Select(item => new WaitingPrice(
                plan.Catalog.NameOf(item.Game, item.MarketHashName, item.MarketHashName), item.Game, item.Reason, item.CheckedAt)).ToArray()),
            new(plan.Scans.Count, plan.ScansPerRun, plan.Scans.Take(Shown).Select(scan => new WaitingInventory(scan.UserId, scan.SteamId, scan.Game, scan.Status, scan.CheckedAt)).ToArray()),
            (await coins.BetsAsync(null, true, cancellationToken)).GroupBy(bet => (bet.Game, bet.MatchId)).Select(series => new WaitingSeries(series.Key.MatchId,
                series.First().MatchName, series.First().BeginAt, series.Count(), series.Select(bet => bet.UserId).Distinct().Count(), series.Sum(bet => bet.Amount)))
                .OrderBy(series => series.BeginAt).ToArray());
    }

    [HttpGet("limits", Name = "getLimits")]
    public ActionResult<IReadOnlyList<BotLimit>> Limits(ulong guildId)
    {
        static int Of(TimeSpan time) => (int)time.TotalMinutes;
        return Ok(new BotLimit[]
        {
            new("inventoriesPerRun", InventoryValuation.ScansPerRun, false),
            new("inventoryAge", Of(InventoryValuation.ScanAge), true, Of(InventoryValuation.FailedScanAge), true),
            new("pricesPerRun", InventoryValuation.PricesPerRun, false),
            new("priceAge", Of(InventoryValuation.PriceAge), true, Of(InventoryValuation.WatchedPriceAge), true),
            new("picturesPerRun", InventoryValuation.IconsPerRun, false),
            new("ratesAge", Of(InventoryValuation.RatesAge), true),
            new("openDotaCalls", GameStatsLimits.OpenDotaBackgroundCalls, false, GameStatsLimits.OpenDotaFreeCalls),
            new("matchDetails", MatchRecaps.DetailsPerRun, false, Of(MatchRecaps.FetchEvery), true),
            new("clipsPerRun", ClipChecks.PerRun, false, Of(ClipChecks.CheckEvery), true),
            new("seriesPerRun", new SettleBetsCommand().MaxSeries, false, Of(CoinRules.SettleTimeout), true),
            new("liveCooldown", Of(LiveRules.Cooldown), true)
        });
    }

    private static string ReleaseServer(IReadOnlyList<ServerSetting> settings) => settings.First(setting => setting.Key == "releases.server").Value;

    private async Task<ServerName[]> ServersAsync(CancellationToken cancellationToken) =>
        (await discord.ListServersAsync(UserId, cancellationToken)).Select(member => new ServerName(member.Server.Id, member.Server.Name)).ToArray();

    /// <summary>Only of a server the owner is in too. With no server chosen the bot posts in its only one.</summary>
    private async Task<IReadOnlyList<TextChannel>> ChannelsAsync(string server, ServerName[] servers, CancellationToken cancellationToken)
    {
        ulong id = server == "0" && servers is [var only] ? only.Id : ulong.TryParse(server, NumberStyles.None, CultureInfo.InvariantCulture, out ulong chosen) ? chosen : 0;
        return servers.Any(item => item.Id == id) ? (await discord.PlacesAsync(id, cancellationToken)).Channels : [];
    }

    private async Task<BotSettingsPage> PageAsync(IReadOnlyList<ServerSetting> settings, ServerName[] servers, CancellationToken cancellationToken) =>
        new(settings, servers, await ChannelsAsync(ReleaseServer(settings), servers, cancellationToken));
}
