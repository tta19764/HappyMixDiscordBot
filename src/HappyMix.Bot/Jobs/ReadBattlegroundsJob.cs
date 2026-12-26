using HappyMix.Application.Hearthstone;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Hourly: looks for a new build of Hearthstone and reads its Battlegrounds cards.</summary>
[DisallowConcurrentExecution]
internal sealed class ReadBattlegroundsJob(BattlegroundsBook book) : IJob
{
    public Task Execute(IJobExecutionContext context) => book.RefreshAsync(context.CancellationToken);
}
