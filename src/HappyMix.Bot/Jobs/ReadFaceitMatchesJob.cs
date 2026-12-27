using HappyMix.Application.Stats;
using MediatR;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Every 10 minutes, saves new FACEIT matches of people who share their stats, and a part of their older ones, for the seasons.</summary>
[DisallowConcurrentExecution]
internal sealed class ReadFaceitMatchesJob(ISender sender) : IJob
{
    public Task Execute(IJobExecutionContext context) => sender.Send(new ReadFaceitMatchesCommand(), context.CancellationToken);
}
