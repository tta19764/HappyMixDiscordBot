using HappyMix.Application.Abstractions.Media;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>Every day: asks AniList for all announced anime. When it doesn't answer, the page shows the older ones and asks again.</summary>
[DisallowConcurrentExecution]
internal sealed class RefreshAnimeJob(IAnimeSeasons seasons, IAnimeNames names) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        var answer = await seasons.RenewAnnouncedAsync(context.CancellationToken);
        // Their Ukrainian and Russian titles too, so the page has them when somebody opens it.
        await names.GetAsync(answer.List?.Titles.Select(title => title.MalId).OfType<int>().ToArray() ?? [], context.CancellationToken);
    }
}
