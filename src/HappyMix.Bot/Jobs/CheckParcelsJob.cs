using HappyMix.Application.Abstractions.Parcels;
using HappyMix.Application.Parcels;
using MediatR;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Every half an hour: asks Nova Poshta about everyone's parcels and tells their owners what changed.</summary>
[DisallowConcurrentExecution]
internal sealed class CheckParcelsJob(ISender sender, IParcelNotifier notifier) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        var notices = await sender.Send(new CheckParcelsCommand(), context.CancellationToken);
        if (notices.IsFailure)
            return;
        foreach (var notice in notices.Value)
            await notifier.TellAsync(notice, context.CancellationToken);
    }
}
