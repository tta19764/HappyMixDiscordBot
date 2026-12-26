using HappyMix.Application.Abstractions.Media;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Every day: asks AniList for all announced anime. When it doesn't answer, the page shows the older ones and asks again.</summary>
[DisallowConcurrentExecution]
internal sealed class RefreshAnimeJob(IAnimeSeasons seasons) : IJob
{
    public Task Execute(IJobExecutionContext context) => seasons.RenewAnnouncedAsync(context.CancellationToken);
}
