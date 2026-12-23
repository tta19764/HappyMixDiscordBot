using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Activity;
using HappyMix.Bot.Services;
using MediatR;
using Microsoft.Extensions.Options;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>
/// Hourly: on Sunday from 23:00 in each server's zone, gives the week's leader of each leaderboard category its weekly title
/// (with coins where the server has them on) and tells the winner on the dashboard's bell.
/// </summary>
[DisallowConcurrentExecution]
internal sealed class AwardWeeklyTitlesJob(ISender sender, DiscordSocketClient discord, NewcomerWatcher newcomers, DashboardNotices notices,
    IOptions<HappyMix.Infrastructure.PandaScore.PandaScoreOptions> options) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        if (discord.ConnectionState != ConnectionState.Connected)
            return;
        foreach (var guild in discord.Guilds)
        {
            var people = guild.Users.Where(user => !user.IsBot && !newcomers.IsTemporary(guild.Id, user.Id)).Select(user => user.Id).ToArray();
            var given = await sender.Send(new AwardWeeklyTitlesCommand(guild.Id, people, options.Value.TimeZoneId), context.CancellationToken);
            foreach (MemberTitle title in given.IsSuccess ? given.Value : [])
                await notices.AddAsync(guild.Id, title.UserId, title.Coins > 0 ? "TitleWonCoins" : "TitleWon",
                    ["Title_" + title.Kind + "_week", title.Coins.ToString(System.Globalization.CultureInfo.InvariantCulture)], $"/profile/{guild.Id}",
                    $"title:{title.Kind}:{title.WeekStart:yyyyMMdd}", context.CancellationToken);
        }
    }
}
