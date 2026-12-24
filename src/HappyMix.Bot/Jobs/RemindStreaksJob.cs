using HappyMix.Application.Streaks;
using MediatR;
using Microsoft.Extensions.Options;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Every minute: reminds members of today's streaks that aren't done yet.</summary>
[DisallowConcurrentExecution]
internal sealed class RemindStreaksJob(ISender sender, IOptions<HappyMix.Infrastructure.PandaScore.PandaScoreOptions> options) : IJob
{
    public Task Execute(IJobExecutionContext context) => sender.Send(new RemindStreaksCommand(options.Value.TimeZoneId), context.CancellationToken);
}
