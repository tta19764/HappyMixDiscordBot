using HappyMix.Application.Activity;
using HappyMix.Bot.Services;
using MediatR;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>
/// Checks whose filled-in weekly hours differ from their voice habits and sends each one a bell notice pointing at the
/// suggestion card (at most once every 30 days). Also drops voice minutes older than the heat map's window.
/// </summary>
[DisallowConcurrentExecution]
internal sealed class VoiceHabitsJob(ISender sender, DashboardNotices notices) : IJob
{
    public async Task Execute(IJobExecutionContext context)
    {
        var cancel = context.CancellationToken;
        var due = await sender.Send(new CheckVoiceSuggestionsCommand(), cancel);
        foreach (var (guildId, userId) in due.IsSuccess ? due.Value : [])
            await notices.AddAsync(guildId, userId, "VoiceSuggestion", [], $"/availability/{guildId}?view=weekly#voice",
                $"voice-suggestion:{userId}:{DateTimeOffset.UtcNow:yyyyMMdd}", cancel);
    }
}
