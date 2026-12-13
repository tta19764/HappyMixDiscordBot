using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Coins;
using HappyMix.Bot.Services;
using MediatR;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>
/// Every 5 minutes: pays each server's activity in coins, charges rented roles for their next hour (taking the role
/// when the coins ran out), gives back rented roles that went missing, and pays out bets on finished series.
/// </summary>
[DisallowConcurrentExecution]
internal sealed class CoinsJob(ISender sender, ICoinStore store, DiscordSocketClient discord, NewcomerWatcher newcomers, CoinRoles roles,
    DashboardNotices notices, PollMessages pollMessages) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        if (discord.ConnectionState != ConnectionState.Connected)
            return;
        var cancel = context.CancellationToken;
        foreach (var settings in await store.ListEnabledAsync(cancel))
            if (discord.GetGuild(settings.GuildId) is { } guild)
            {
                var people = guild.Users.Where(user => !user.IsBot && !newcomers.IsTemporary(guild.Id, user.Id)).Select(user => user.Id).ToArray();
                await sender.Send(new PayActivityCommand(guild.Id, people), cancel);
            }

        var ended = await sender.Send(new ChargeRentalsCommand(), cancel);
        foreach (var rental in ended.IsSuccess ? ended.Value : [])
        {
            await roles.TakeAsync(rental);
            string roleName = discord.GetGuild(rental.GuildId)?.GetRole(rental.RoleId)?.Name ?? "";
            await notices.AddAsync(rental.GuildId, rental.UserId, "RentEnded", [roleName], $"/coins/{rental.GuildId}?tab=shop",
                $"rent-ended:{rental.Id}", cancel);
        }
        await roles.RepairAsync(await store.RentalsAsync(null, true, cancel));

        string language = roles.Language;
        var decided = await sender.Send(new ResolveAppealsCommand(NotificationText.Get(language, "Coins_AppealUpheldNote"),
            NotificationText.Get(language, "Coins_AppealOverturnedNote")), cancel);
        foreach (var result in decided.IsSuccess ? decided.Value : [])
        {
            var appeal = result.Appeal;
            await roles.PostAppealResultAsync(await store.GetSettingsAsync(appeal.GuildId, cancel), result);
            await pollMessages.SyncAsync(appeal.PollId, appeal.GuildId, cancel); // the card shows the vote has ended
            foreach (ulong person in new[] { appeal.UserId, appeal.By })
                await notices.AddAsync(appeal.GuildId, person, "Appeal" + result.Outcome, [appeal.Amount.ToString(System.Globalization.CultureInfo.InvariantCulture)],
                    $"/coins/{appeal.GuildId}", $"appeal:{appeal.Id}", cancel);
        }

        var settled = await sender.Send(new SettleBetsCommand(), cancel);
        foreach (var bet in settled.IsSuccess ? settled.Value : [])
            await notices.AddAsync(bet.GuildId, bet.UserId, bet.Payout > bet.Amount ? "BetWon" : bet.Payout == bet.Amount ? "BetRefunded" : "BetLost",
                [bet.MatchName, (bet.Payout ?? 0).ToString(System.Globalization.CultureInfo.InvariantCulture)], $"/coins/{bet.GuildId}?tab=bets",
                $"bet:{bet.Id}", cancel);
    }
}
