using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Settings;
using Microsoft.Extensions.Primitives;
using Quartz;

namespace HappyMix.Bot.Services;

/// <summary>Lists and runs the repeated jobs, and keeps their intervals at what the bot's owner chose (<see cref="BotJobs"/>).</summary>
internal sealed partial class JobSchedule(ISchedulerFactory schedulers, IConfiguration configuration, TimeProvider clock, ILogger<JobSchedule> logger) : IJobSchedule, IHostedService, IDisposable
{
    private readonly SemaphoreSlim applying = new(1, 1);
    private IDisposable? changes;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await ApplyAsync(cancellationToken);
        changes = ChangeToken.OnChange(configuration.GetReloadToken, () => _ = ApplyQuietlyAsync());
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        changes?.Dispose();
        return Task.CompletedTask;
    }

    public void Dispose()
    {
        changes?.Dispose();
        applying.Dispose();
    }

    public async Task<IReadOnlyList<JobState>> ListAsync(CancellationToken cancellationToken = default)
    {
        var scheduler = await schedulers.GetScheduler(cancellationToken);
        var running = (await scheduler.GetCurrentlyExecutingJobs(cancellationToken)).Select(job => job.JobDetail.Key.Name).ToHashSet();
        var jobs = new List<JobState>();
        foreach (var job in BotJobs.All)
            if (await TriggerAsync(scheduler, job.Name, cancellationToken) is { } trigger)
                jobs.Add(new(job.Name, (int)trigger.RepeatInterval.TotalMinutes, trigger.GetPreviousFireTimeUtc(), trigger.GetNextFireTimeUtc(), running.Contains(job.Name)));
        return jobs;
    }

    public async Task<bool> RunAsync(string name, CancellationToken cancellationToken = default)
    {
        if (BotJobs.Find(name) is null)
            return false;
        await (await schedulers.GetScheduler(cancellationToken)).TriggerJob(new JobKey(name), cancellationToken);
        return true;
    }

    /// <summary>Gives every job whose interval was changed a new trigger. The next run keeps its distance from the last one.</summary>
    internal async Task ApplyAsync(CancellationToken cancellationToken = default)
    {
        await applying.WaitAsync(cancellationToken);
        try
        {
            var scheduler = await schedulers.GetScheduler(cancellationToken);
            foreach (var job in BotJobs.All)
            {
                var every = TimeSpan.FromMinutes(Math.Clamp(configuration.GetValue(job.Path, job.Every), job.Min, job.Max));
                if (await TriggerAsync(scheduler, job.Name, cancellationToken) is not { } trigger || trigger.RepeatInterval == every)
                    continue;
                var soon = clock.GetUtcNow().AddSeconds(5);
                var start = trigger.GetPreviousFireTimeUtc() is { } last ? last + every : trigger.StartTimeUtc;
                await scheduler.RescheduleJob(trigger.Key, TriggerBuilder.Create().ForJob(job.Name).WithIdentity(trigger.Key).StartAt(start < soon ? soon : start)
                    .WithSimpleSchedule(schedule => schedule.WithInterval(every).RepeatForever()).Build(), cancellationToken);
                LogInterval(logger, job.Name, every);
            }
        }
        finally
        {
            applying.Release();
        }
    }

    private async Task ApplyQuietlyAsync()
    {
        try
        {
            await ApplyAsync();
        }
        catch (Exception error) when (error is SchedulerException or ObjectDisposedException or InvalidOperationException)
        {
            LogFailed(logger, error);
        }
    }

    private static async Task<ISimpleTrigger?> TriggerAsync(IScheduler scheduler, string job, CancellationToken cancellationToken) =>
        await scheduler.GetTrigger(new TriggerKey(job + "-trigger"), cancellationToken) as ISimpleTrigger;

    [LoggerMessage(Level = LogLevel.Information, Message = "Job {Job} runs every {Interval}")]
    private static partial void LogInterval(ILogger logger, string job, TimeSpan interval);

    [LoggerMessage(Level = LogLevel.Error, Message = "Job intervals couldn't be changed")]
    private static partial void LogFailed(ILogger logger, Exception error);
}
