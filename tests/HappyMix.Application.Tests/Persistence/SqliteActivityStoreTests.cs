using HappyMix.Application.Abstractions.Activity;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

public sealed class SqliteActivityStoreTests
{
    private static readonly DateTimeOffset Noon = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task VoiceOverMidnightIsSplitBetweenDaysAndTotalsAddUp()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IActivityStore>();
        var lateEvening = new DateTimeOffset(2026, 12, 1, 23, 30, 0, TimeSpan.Zero);
        await store.AddVoiceAsync(1, 10, 100, lateEvening, lateEvening.AddHours(1));
        await store.AddVoiceAsync(1, 10, 100, Noon, Noon.AddMinutes(10));
        await store.AddChannelVoiceAsync(1, 100, lateEvening, lateEvening.AddHours(1));
        await store.AddChannelVoiceAsync(1, 100, Noon, Noon.AddMinutes(10));
        await store.AddMessageAsync(1, 10, 200, Noon);
        await store.AddMessageAsync(1, 11, 200, Noon);
        await store.AddMessageAsync(2, 10, 300, Noon);

        var days = await store.DaysAsync(1, Noon.AddDays(-1));
        Assert.Equal([2400L, 1800L], days.Select(day => day.VoiceSeconds));
        Assert.Equal(2, days[0].People);

        var member = Assert.Single(await store.MembersAsync(1, null), total => total.Id == 10);
        Assert.Equal(3600 + 600, member.VoiceSeconds);
        Assert.Equal(1, member.Messages);
        Assert.Equal(lateEvening.AddHours(1), member.LastSeen);

        var channels = await store.ChannelsAsync(1, null);
        Assert.Equal(2, channels.Single(total => total.Id == 200).Messages);
    }

    [Fact]
    public async Task LastVoiceKeepsTheLatestJoinAndTheLastTimeSeenThere()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IActivityStore>();
        await store.AddVoiceAsync(1, 10, 100, Noon.AddHours(-3), Noon.AddHours(-2)); // seen before joins were recorded
        await store.VoiceJoinedAsync(1, 11, Noon);
        await store.AddVoiceAsync(1, 11, 100, Noon, Noon.AddMinutes(30));
        await store.VoiceJoinedAsync(1, 11, Noon.AddHours(1));
        await store.AddVoiceAsync(1, 11, 100, Noon, Noon.AddMinutes(10)); // a late write doesn't move "seen" back
        await store.VoiceJoinedAsync(2, 12, Noon);

        var last = await store.LastVoiceAsync(1);
        Assert.Equal(2, last.Count);
        Assert.Equal(new LastVoice(null, Noon.AddHours(-2)), last[10]);
        Assert.Equal(Noon.AddHours(-2), last[10].When);
        Assert.Equal(new LastVoice(Noon.AddHours(1), Noon.AddHours(1)), last[11]);
    }

    [Fact]
    public async Task PeriodLimitsTotalsButLastSeenIsAllTime()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IActivityStore>();
        await store.AddMessageAsync(1, 10, 100, Noon.AddDays(-40));
        var member = Assert.Single(await store.MembersAsync(1, Noon.AddDays(-7)));
        Assert.Equal(0, member.Messages);
        Assert.Equal(Noon.AddDays(-40), member.LastSeen);

        await store.ForgetChannelsAsync(1, [100]);
        Assert.Empty(await store.ChannelsAsync(1, null));
    }

    [Fact]
    public async Task DaysSplitMutedTimeAndBotMessages()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IActivityStore>();
        await store.AddVoiceAsync(1, 10, 100, Noon, Noon.AddHours(2));
        await store.AddMutedAsync(1, 10, 100, Noon, Noon.AddMinutes(30));
        await store.AddMessageAsync(1, 10, 200, Noon);
        await store.AddMessageAsync(1, 99, 200, Noon);
        await store.AddMessageAsync(1, 99, 200, Noon);

        var day = Assert.Single(await store.DaysAsync(1, Noon.AddDays(-1), [99]));
        Assert.Equal((7200L, 1800L, 3, 2), (day.VoiceSeconds, day.MutedSeconds, day.Messages, day.BotMessages));
        Assert.Equal(0, Assert.Single(await store.DaysAsync(1, Noon.AddDays(-1))).BotMessages);
        Assert.Equal(1800, Assert.Single(await store.MemberDaysAsync(1, 10, Noon.AddDays(-1))).MutedSeconds);
    }

    [Fact]
    public async Task TrackingStartIsKeptFromTheFirstCall()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IActivityStore>();
        Assert.Null(await store.TrackingSinceAsync(1));
        await store.StartAsync(1, Noon);
        await store.StartAsync(1, Noon.AddDays(3));
        Assert.Equal(Noon, await store.TrackingSinceAsync(1));
    }

    [Fact]
    public async Task ChannelVoiceCountsOnceAndMembersKeepTheirOwnTime()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IActivityStore>();
        // Two people in the same channel for the same hour: the channel had one hour, each member one hour.
        await store.AddVoiceAsync(1, 10, 100, Noon, Noon.AddHours(1));
        await store.AddVoiceAsync(1, 11, 100, Noon, Noon.AddHours(1));
        await store.AddChannelVoiceAsync(1, 100, Noon, Noon.AddHours(1));
        await store.AddMessageAsync(1, 10, 100, Noon);

        var channel = Assert.Single(await store.ChannelsAsync(1, null));
        Assert.Equal(3600, channel.VoiceSeconds);
        Assert.Equal(1, channel.Messages);
        var day = Assert.Single(await store.DaysAsync(1, Noon.AddDays(-1)));
        // The daily chart adds up each member's time: two people for an hour make two hours.
        Assert.Equal((7200L, 1, 2), (day.VoiceSeconds, day.Messages, day.People));
        Assert.Equal(3600, Assert.Single(await store.MemberChannelsAsync(1, 11, null)).VoiceSeconds);
        Assert.Equal(3600, Assert.Single(await store.MemberDaysAsync(1, 10, Noon.AddDays(-1))).VoiceSeconds);
    }
}
