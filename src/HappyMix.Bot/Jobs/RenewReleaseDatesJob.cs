using HappyMix.Application.Calendar;
using MediatR;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Every three hours: when the titles on watchlists come out, for the calendar. Series and films are asked about once a day.</summary>
[DisallowConcurrentExecution]
internal sealed class RenewReleaseDatesJob(ISender sender) : IJob
{
    public Task Execute(IJobExecutionContext context) => sender.Send(new RenewReleaseDatesCommand(), context.CancellationToken);
}
