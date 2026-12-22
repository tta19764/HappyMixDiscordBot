using HappyMix.Application.Clips;
using MediatR;
using Quartz;

namespace HappyMix.Bot.Jobs;

/// <summary>
/// Every hour, checks up to 100 Outplayed clips not checked for about a day, so each clip is checked about once a day.
/// Clips missing twice in a row are hidden from the library until they are found again.
/// </summary>
[DisallowConcurrentExecution]
internal sealed partial class CheckClipsJob(ISender sender, ILogger<CheckClipsJob> logger) : IJob
{

    public async Task Execute(IJobExecutionContext context)
    {
        var run = await sender.Send(new CheckClipsCommand(HappyMix.Application.Clips.ClipChecks.PerRun, TimeSpan.FromSeconds(1)), context.CancellationToken);
        if (!run.IsSuccess || run.Value.Checked == 0)
            return;
        if (run.Value.Outage)
            LogOutage(logger, run.Value.Checked, run.Value.Missing);
        else if (run.Value.Missing > 0)
            LogChecked(logger, run.Value.Checked, run.Value.Missing);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Checked {Checked} Outplayed clips: {Missing} missing.")]
    private static partial void LogChecked(ILogger logger, int @checked, int missing);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Checked {Checked} Outplayed clips and {Missing} looked missing: Outplayed may be down, so none were hidden.")]
    private static partial void LogOutage(ILogger logger, int @checked, int missing);
}
