using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Esports;
using MediatR;
using Microsoft.Extensions.Options;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Hourly: on each server's first day of the esports week, from 10:00 in its zone, posts the week's matches where it's on.</summary>
[DisallowConcurrentExecution]
internal sealed class PostEsportsWeeksJob(ISender sender, DiscordSocketClient discord,
    IOptions<HappyMix.Infrastructure.PandaScore.PandaScoreOptions> options, IOptions<CommunityDefaults> community) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        if (discord.ConnectionState != ConnectionState.Connected)
            return;
        await sender.Send(new PostEsportsWeeksCommand(discord.Guilds.Select(guild => guild.Id).ToArray(), options.Value.TimeZoneId,
            community.Value.LanguageCode), context.CancellationToken);
    }
}
