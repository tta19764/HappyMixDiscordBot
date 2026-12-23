using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Coins;
using HappyMix.Application.Looks;
using HappyMix.Bot.Services;
using MediatR;
using Microsoft.Extensions.Logging;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>
/// Every 5 minutes: pays each server's activity in coins, charges rented roles for their next hour (taking the role
/// when the coins ran out) and rented looks for their next week, gives looks that were earned, gives back rented roles that went missing, decides appeals, gives waiting bets the
/// bookmakers' coefficient once there is one, and pays out bets on finished series. Each step runs on its own: one that fails is logged and the others still run (a failing appeal step once kept
/// every bet from being paid).
/// </summary>
[DisallowConcurrentExecution]
internal sealed partial class CoinsJob(ISender sender, ICoinStore store, DiscordSocketClient discord, NewcomerWatcher newcomers, CoinRoles roles,
    DashboardNotices notices, PollMessages pollMessages, LiveHub hub, ILogger<CoinsJob> logger) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        if (discord.ConnectionState != ConnectionState.Connected)
            return;
        var cancel = context.CancellationToken;
        await StepAsync("activity", async () =>
        {
            foreach (var settings in await store.ListEnabledAsync(cancel))
                if (discord.GetGuild(settings.GuildId) is { } guild)
                {
                    var people = guild.Users.Where(user => !user.IsBot && !newcomers.IsTemporary(guild.Id, user.Id)).Select(user => user.Id).ToArray();
                    await sender.Send(new PayActivityCommand(guild.Id, people), cancel);
                }
        });
        await StepAsync("rentals", async () =>
        {
            var ended = await sender.Send(new ChargeRentalsCommand(), cancel);
            foreach (var rental in ended.IsSuccess ? ended.Value : [])
            {
                await roles.TakeAsync(rental);
                string roleName = discord.GetGuild(rental.GuildId)?.GetRole(rental.RoleId)?.Name ?? "";
                await notices.AddAsync(rental.GuildId, rental.UserId, "RentEnded", [roleName], $"/coins/{rental.GuildId}?tab=shop",
                    $"rent-ended:{rental.Id}", cancel);
            }
            await roles.RepairAsync(await store.RentalsAsync(null, true, cancel));
        });
        await StepAsync("looks", async () =>
        {
            var ended = await sender.Send(new ChargeLooksCommand((guild, user) => discord.GetGuild(guild)?.GetUser(user)?.GuildPermissions.Administrator == true), cancel);
            foreach (var look in ended.IsSuccess ? ended.Value : [])
            {
                hub.Refresh(look.GuildId, "looks");
                await notices.AddAsync(look.GuildId, look.UserId, "LookEnded", ["App_Look_" + look.LookId.Replace('-', '_')], $"/coins/{look.GuildId}?tab=looks",
                    $"look-ended:{look.Id}", cancel);
            }
            foreach (var settings in await store.ListEnabledAsync(cancel))
                if (discord.GetGuild(settings.GuildId) is { } guild)
                {
                    var people = guild.Users.Where(user => !user.IsBot && !newcomers.IsTemporary(guild.Id, user.Id)).Select(user => user.Id).ToArray();
                    var earned = await sender.Send(new AwardLooksCommand(guild.Id, people), cancel);
                    foreach (var look in earned.IsSuccess ? earned.Value : [])
                    {
                        hub.Refresh(look.GuildId, "looks");
                        await notices.AddAsync(look.GuildId, look.UserId, "LookEarned", ["App_Look_" + look.LookId.Replace('-', '_')], $"/coins/{look.GuildId}?tab=looks",
                            $"look-earned:{look.LookId}", cancel);
                    }
                }
        });
        await StepAsync("appeals", async () =>
        {
            string language = roles.Language;
            var decided = await sender.Send(new ResolveAppealsCommand(NotificationText.Template(language, "Coins_AppealUpheldNote"),
                NotificationText.Template(language, "Coins_AppealOverturnedNote")), cancel);
            foreach (var result in decided.IsSuccess ? decided.Value : [])
            {
                var appeal = result.Appeal;
                await roles.PostAppealResultAsync(await store.GetSettingsAsync(appeal.GuildId, cancel), result);
                await pollMessages.SyncAsync(appeal.PollId, appeal.GuildId, cancel); // the card shows the vote has ended
                foreach (ulong person in new[] { appeal.UserId, appeal.By })
                    await notices.AddAsync(appeal.GuildId, person, "Appeal" + result.Outcome, [appeal.Amount.ToString(System.Globalization.CultureInfo.InvariantCulture)],
                        $"/coins/{appeal.GuildId}", $"appeal:{appeal.Id}", cancel);
            }
        });
        await StepAsync("coefficients", async () =>
        {
            var priced = await sender.Send(new PriceBetsCommand(), cancel);
            foreach (var bet in priced.IsSuccess ? priced.Value : [])
                await notices.AddAsync(bet.GuildId, bet.UserId, "BetPriced", [bet.MatchName, bet.TeamName, CoinRules.FormatOdds(bet.Pays)],
                    $"/coins/{bet.GuildId}?tab=bets", $"bet-priced:{bet.Id}", cancel);
        });
        await StepAsync("bets", async () =>
        {
            var settled = await sender.Send(new SettleBetsCommand(), cancel);
            foreach (var bet in settled.IsSuccess ? settled.Value : [])
                await notices.AddAsync(bet.GuildId, bet.UserId, bet.Payout > bet.Amount ? "BetWon" : bet.Payout == bet.Amount ? "BetRefunded" : "BetLost",
                    [bet.MatchName, (bet.Payout ?? 0).ToString(System.Globalization.CultureInfo.InvariantCulture)], $"/coins/{bet.GuildId}?tab=bets",
                    $"bet:{bet.Id}", cancel);
        });
    }

    private async Task StepAsync(string step, Func<Task> run)
    {
        try
        {
            await run();
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            StepFailed(logger, error, step);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Coins job step {Step} failed")]
    private static partial void StepFailed(ILogger logger, Exception error, string step);
}
