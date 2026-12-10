using HappyMix.Application.Live;
using HappyMix.Bot.Services;
using MediatR;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Every five minutes: confirms Discord "Playing" statuses, then ends games no source has confirmed for a while.</summary>
[DisallowConcurrentExecution]
internal sealed class SweepPlayingJob(LivePresenceWatcher presence, ISender sender) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        await presence.SweepAsync();
        await sender.Send(new CloseStalePlayingCommand(), context.CancellationToken);
    }
}
