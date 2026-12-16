using System.Globalization;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Coins;
using HappyMix.Application.Inventory;
using HappyMix.Application.Stats;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;
using Quartz;
using Quartz.Impl.Matchers;

namespace HappyMix.Bot.Web;

/// <summary>A scheduled job: how often it runs, when it last ran and runs next, and whether it is running now.</summary>
public sealed record DevJob(string Name, TimeSpan? Every, DateTimeOffset? Previous, DateTimeOffset? Next, bool Running, bool Paused);

/// <summary>A limit the bot keeps to: where, what, its value, and why.</summary>
public sealed record DevLimit(string Area, string Name, string Value, string Note);

/// <summary>A member as the developer page lists them, with the personal settings it can change for them.</summary>
public sealed record DevMember(MemberProfile Profile, InventoryCurrency Currency, bool Shared, int SteamAccounts);

/// <summary>
/// The developer page, for the bot's owners (<see cref="BotOwners"/>): every scheduled job, the queues (Steam refresh,
/// bets waiting to be settled), the limits the bot keeps to, and members whose settings can be changed for them.
/// </summary>
public sealed record DevPage(ulong GuildId, string GuildName, IReadOnlyList<DevJob> Jobs, QueuePage Queue, IReadOnlyList<CoinBet> Bets,
    IReadOnlyList<DevLimit> Limits, IReadOnlyList<DevMember> Members, string? Search, BannerModel? Banner)
{
    /// <summary>"10 min", "6 h", "1 d 2 h".</summary>
    public static string Span(TimeSpan span) => span.TotalMinutes < 60 ? $"{span.TotalMinutes:0} min"
        : span.TotalHours < 24 ? $"{span.TotalHours:0.#} h" : $"{span.Days} d" + (span.Hours > 0 ? $" {span.Hours} h" : "");
}

public sealed partial class DashboardController
{
    /// <summary>GameStatsDirectory.FreeBackgroundCalls, which is internal to Infrastructure (a test keeps the two equal).</summary>
    internal const int OpenDotaBackgroundCalls = 1500;

    /// <summary>The limits the bot keeps to, with what each is for.</summary>
    internal static IReadOnlyList<DevLimit> DevLimits() =>
    [
        new("Steam", "Inventory reads per run", InventoryValuation.ScansPerRun.ToString(CultureInfo.InvariantCulture), "Every 10 min; spare reads fetch item names in Ukrainian and Russian"),
        new("Steam", "Inventory read again after", DevPage.Span(InventoryValuation.ScanAge), $"{DevPage.Span(InventoryValuation.FailedScanAge)} after a failed read"),
        new("Steam", "Prices per run", InventoryValuation.PricesPerRun.ToString(CultureInfo.InvariantCulture), "Market priceoverview; stops early when Steam rate-limits"),
        new("Steam", "Price asked again after", DevPage.Span(InventoryValuation.PriceAge), $"{DevPage.Span(InventoryValuation.WatchedPriceAge)} for items with price alerts"),
        new("Steam", "Item pictures per run", InventoryValuation.IconsPerRun.ToString(CultureInfo.InvariantCulture), "Read from the market listing page"),
        new("Exchange rates", "Read again after", DevPage.Span(InventoryValuation.RatesAge), "National Bank of Ukraine"),
        new("OpenDota", "Background calls a day", OpenDotaBackgroundCalls.ToString(CultureInfo.InvariantCulture), "Of 2,000 free a day without a key; the rest is kept for Refresh clicks"),
        new("Match recaps", "Match details per run", MatchRecaps.DetailsPerRun.ToString(CultureInfo.InvariantCulture), $"A member's history is read every {DevPage.Span(MatchRecaps.FetchEvery)}"),
        new("Clips", "Checked per run", HappyMix.Bot.Jobs.CheckClipsJob.PerRun.ToString(CultureInfo.InvariantCulture), $"Each again after {DevPage.Span(HappyMix.Application.Clips.ClipChecks.CheckEvery)}"),
        new("Coins", "Series settled per run", new SettleBetsCommand().MaxSeries.ToString(CultureInfo.InvariantCulture), $"Every 5 min; bets refunded {DevPage.Span(CoinRules.SettleTimeout)} after a start that never finished"),
        new("Live", "Announcement cooldown", DevPage.Span(HappyMix.Application.Live.LiveRules.Cooldown), "Per group and game")
    ];

    [HttpGet("/dev/{guildId}")]
    public async Task<IActionResult> Dev(ulong guildId, string? q, [FromServices] IConfiguration configuration, [FromServices] ISchedulerFactory schedulers,
        [FromServices] IInventoryStore inventory, [FromServices] ICoinStore coins, [FromServices] HappyMix.Application.Abstractions.Players.IPlayerGameStore players)
    {
        if (!BotOwners.Is(User, configuration) || await GetDiscordMemberAsync(guildId) is not { } member)
            return NotFound();
        RememberServer(guildId);
        ViewData["NavGuildName"] = GuildName(guildId);
        var cancel = HttpContext.RequestAborted;

        var scheduler = await schedulers.GetScheduler(cancel);
        var running = (await scheduler.GetCurrentlyExecutingJobs(cancel)).Select(job => job.JobDetail.Key).ToHashSet();
        var jobs = new List<DevJob>();
        foreach (var key in (await scheduler.GetJobKeys(GroupMatcher<JobKey>.AnyGroup(), cancel)).OrderBy(key => key.Name, StringComparer.Ordinal))
        {
            var triggers = await scheduler.GetTriggersOfJob(key, cancel);
            var trigger = triggers.FirstOrDefault();
            bool paused = trigger is not null && await scheduler.GetTriggerState(trigger.Key, cancel) == TriggerState.Paused;
            jobs.Add(new DevJob(key.Name, (trigger as ISimpleTrigger)?.RepeatInterval, trigger?.GetPreviousFireTimeUtc(), trigger?.GetNextFireTimeUtc(),
                running.Contains(key), paused));
        }

        var (profiles, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var names = profiles.ToDictionary(pair => pair.Key, pair => pair.Value.DisplayName);
        var plan = (await sender.Send(new GetRefreshPlanQuery(member.Id, ItemLanguage()), cancel)).Value;
        var steam = (await players.ListVerifiedSteamAsync()).ToLookup(account => account.UserId);
        string? search = string.IsNullOrWhiteSpace(q) ? null : q.Trim();
        var shared = await inventory.SharedAsync(cancel);
        var members = new List<DevMember>();
        foreach (var profile in profiles.Values.Where(profile => profile.InServer && !profile.IsBot
                     && (search is null || profile.DisplayName.Contains(search, StringComparison.CurrentCultureIgnoreCase)
                         || profile.Username?.Contains(search, StringComparison.CurrentCultureIgnoreCase) == true))
                     .OrderBy(profile => profile.DisplayName, StringComparer.CurrentCultureIgnoreCase).Take(50))
            members.Add(new DevMember(profile, await inventory.CurrencyAsync(profile.Id, cancel), shared.Contains(profile.Id), steam[profile.Id].Count()));

        var banner = TempData["MessageTitle"] is string title ? new BannerModel(TempData["MessageKind"] as string ?? "success", title, TempData["Message"] as string) : null;
        return View("Dev", new DevPage(guildId, GuildName(guildId), jobs, new QueuePage(plan, false, names, true, member.Id),
            (await coins.BetsAsync(null, true, cancel)).OrderBy(bet => bet.BeginAt).ToArray(), DevLimits(), members, search, banner));
    }

    /// <summary>Runs a job now, outside its schedule.</summary>
    [HttpPost("/dev/{guildId}/jobs/{name}/run")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DevRunJob(ulong guildId, string name, [FromServices] IConfiguration configuration, [FromServices] ISchedulerFactory schedulers)
    {
        if (!BotOwners.Is(User, configuration))
            return NotFound();
        var scheduler = await schedulers.GetScheduler(HttpContext.RequestAborted);
        var key = new JobKey(name);
        if (!await scheduler.CheckExists(key, HttpContext.RequestAborted))
            return NotFound();
        await scheduler.TriggerJob(key, HttpContext.RequestAborted);
        return DevDone(guildId, text["Dev_JobStarted", name].Value, "#jobs");
    }

    /// <summary>Changes a member's inventory settings for them: the currency they see, and whether their value is shared.</summary>
    [HttpPost("/dev/{guildId}/members/{userId}")]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> DevMemberSettings(ulong guildId, ulong userId, string currency, bool shared, string? q,
        [FromServices] IConfiguration configuration)
    {
        if (!BotOwners.Is(User, configuration))
            return NotFound();
        if (!Enum.TryParse<InventoryCurrency>(currency, true, out var picked) || !Enum.IsDefined(picked))
            return BadRequest();
        await sender.Send(new SetInventoryCurrencyCommand(userId, picked), HttpContext.RequestAborted);
        await sender.Send(new SetInventorySharingCommand(userId, shared), HttpContext.RequestAborted);
        return DevDone(guildId, text["Dev_MemberSaved"].Value, (string.IsNullOrWhiteSpace(q) ? "" : "?q=" + Uri.EscapeDataString(q.Trim())) + "#members");
    }

    private RedirectResult DevDone(ulong guildId, string title, string tail)
    {
        TempData["MessageKind"] = "success";
        TempData["MessageTitle"] = title;
        return Redirect($"/dev/{guildId}{tail}");
    }
}
