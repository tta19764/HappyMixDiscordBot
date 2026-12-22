using HappyMix.Application.Settings;
using HappyMix.Bot.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Quartz;
using Quartz.Impl;

namespace HappyMix.Application.Tests.Jobs;

public sealed class JobScheduleTests
{
    private sealed class Nothing : IJob
    {
        public Task Execute(IJobExecutionContext context) => Task.CompletedTask;
    }

    /// <summary>The scheduler never starts, so no job runs.</summary>
    [Fact]
    public async Task IntervalsFollowTheConfigurationWithinTheLimits()
    {
        var factory = new StdSchedulerFactory(new System.Collections.Specialized.NameValueCollection { ["quartz.scheduler.instanceName"] = Guid.NewGuid().ToString("N") });
        var scheduler = await factory.GetScheduler();
        foreach (var job in BotJobs.All)
            await scheduler.ScheduleJob(JobBuilder.Create<Nothing>().WithIdentity(job.Name).Build(), TriggerBuilder.Create().WithIdentity(job.Name + "-trigger")
                .StartAt(DateTimeOffset.UtcNow.AddMinutes(3)).WithSimpleSchedule(schedule => schedule.WithIntervalInMinutes(job.Every).RepeatForever()).Build());
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Jobs:coins:Minutes"] = "20", ["Jobs:check-clips:Minutes"] = "1" }).Build();
        using var schedule = new JobSchedule(factory, configuration, TimeProvider.System, NullLogger<JobSchedule>.Instance);
        await schedule.ApplyAsync();

        var states = (await schedule.ListAsync()).ToDictionary(state => state.Name);
        Assert.Equal(BotJobs.All.Count, states.Count);
        Assert.Equal(20, states["coins"].Every);
        Assert.Equal(30, states["check-clips"].Every); // never more often than its limit
        Assert.Equal(10, states["refresh-matches"].Every);

        configuration["Jobs:coins:Minutes"] = null;
        await schedule.ApplyAsync();
        Assert.Equal(5, (await schedule.ListAsync()).Single(state => state.Name == "coins").Every);
        await scheduler.Shutdown();
    }
}
