using HappyMix.Application.Abstractions.Logs;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Bot.Logging;
using HappyMix.Bot.Services;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

/// <summary>The dashboard's bell: who sees which notice, repeats, reading, and which live events reach which tab.</summary>
public sealed class DashboardNoticeTests
{
    private static readonly DateTimeOffset Noon = new(2026, 12, 9, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task MembersSeeTheirOwnEveryonesAndAsAdminsTheAdminsNotices()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IDashboardNoticeStore>();
        await store.AddAsync(1, NoticeAudience.Admins, "NewcomerJoined", ["Anna"], "/newcomers/1", Noon);
        await store.AddAsync(1, NoticeAudience.Everyone, "BirthdayToday", ["Bob"], null, Noon, "birthday:5:2026");
        Assert.Equal(0, await store.AddAsync(1, NoticeAudience.Everyone, "BirthdayToday", ["Bob"], null, Noon, "birthday:5:2026"));
        await store.AddAsync(1, 10, "PollStarted", ["Map?"], "/votes/1", Noon);
        await store.AddAsync(1, 11, "PollStarted", ["Other"], "/votes/1", Noon);
        await store.AddAsync(2, NoticeAudience.Everyone, "BirthdayToday", ["Elsewhere"], null, Noon);

        var member = await store.InboxAsync(1, 10, admin: false, 20);
        Assert.Equal(["PollStarted", "BirthdayToday"], member.Notices.Select(notice => notice.Kind));
        Assert.Equal(["Map?"], member.Notices[0].Args);
        Assert.Equal(2, member.Unread);
        var admin = await store.InboxAsync(1, 12, admin: true, 20);
        Assert.Equal(["BirthdayToday", "NewcomerJoined"], admin.Notices.Select(notice => notice.Kind));

        await store.MarkReadAsync(1, 10);
        Assert.Equal(0, (await store.InboxAsync(1, 10, false, 20)).Unread);
        await store.AddAsync(1, NoticeAudience.Everyone, "MatchStarted", ["A vs B", "Major"], null, Noon.AddHours(1));
        var later = await store.InboxAsync(1, 10, false, 20);
        Assert.Equal(1, later.Unread);
        Assert.True(later.Notices[0].Id > later.ReadUpTo);

        await store.PruneAsync(Noon.AddMinutes(30));
        Assert.Equal(["MatchStarted"], (await store.InboxAsync(1, 10, false, 20)).Notices.Select(notice => notice.Kind));
    }

    [Fact]
    public void LiveEventsReachOnlyTheTabsTheyAreFor()
    {
        var hub = new LiveHub();
        var member = hub.Join(1, 10, admin: false);
        var admin = hub.Join(1, 20, admin: true);
        var elsewhere = hub.Join(2, 10, admin: true);

        hub.Notify(1, NoticeAudience.Admins);
        hub.Notify(1, 10);
        hub.Refresh(1, "voice", TimeSpan.FromMinutes(1));
        hub.Refresh(1, "voice", TimeSpan.FromMinutes(1));
        hub.Refresh(1, "newcomers");

        Assert.Equal(["notify", "refresh:voice", "refresh:newcomers"], Drain(member));
        Assert.Equal(["notify", "refresh:voice", "refresh:newcomers"], Drain(admin));
        Assert.Empty(Drain(elsewhere));
        hub.Leave(member);
        Assert.Equal(2, hub.Count);
    }

    [Fact]
    public void ChangesThatComeCloseTogetherEndInOneMoreRefresh()
    {
        var clock = new HandClock(Noon);
        var hub = new LiveHub(clock);
        var tab = hub.Join(1, 10, admin: false);
        var pause = TimeSpan.FromSeconds(1);

        hub.Refresh(1, "voice", pause);
        hub.Refresh(1, "voice", pause);
        hub.Refresh(1, "voice", pause);
        Assert.Single(Drain(tab));
        clock.Advance(pause);
        Assert.Equal(["refresh:voice"], Drain(tab));
        clock.Advance(pause * 3);
        Assert.Empty(Drain(tab));

        hub.RefreshEverywhere("voice", pause);
        Assert.Equal(["refresh:voice"], Drain(tab));
    }

    [Theory]
    [InlineData("Couldn't post: 50013: Missing Permissions", 1UL, LogSeverity.Warning, true)]
    [InlineData("Missing Access", 1UL, LogSeverity.Error, true)]
    [InlineData("Couldn't post: 50013", null, LogSeverity.Warning, false)]
    [InlineData("Missing Permissions", 1UL, LogSeverity.Information, false)]
    [InlineData("Timed out", 1UL, LogSeverity.Error, false)]
    public void OnlyRefusedPermissionsInAServerAreNoticed(string message, ulong? guildId, LogSeverity level, bool notice) =>
        Assert.Equal(notice, DatabaseLogWriter.IsPermissionFailure(new LogEntry(1, Noon, level, "Discord", "HappyMix.Bot.Services.PollMessages",
            message, null, guildId, null, null)));

    /// <summary>A clock moved by hand, whose timers ring when it passes them.</summary>
    private sealed class HandClock(DateTimeOffset now) : TimeProvider
    {
        private readonly List<Ring> rings = [];

        public override DateTimeOffset GetUtcNow() => now;

        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            var ring = new Ring(rings, () => callback(state), now + dueTime);
            rings.Add(ring);
            return ring;
        }

        public void Advance(TimeSpan by)
        {
            now += by;
            foreach (var ring in rings.Where(ring => ring.At <= now).ToArray())
            {
                rings.Remove(ring);
                ring.Call();
            }
        }

        private sealed class Ring(List<Ring> rings, Action call, DateTimeOffset at) : ITimer
        {
            public DateTimeOffset At => at;
            public void Call() => call();
            public bool Change(TimeSpan dueTime, TimeSpan period) => false;
            public void Dispose() => rings.Remove(this);

            public ValueTask DisposeAsync()
            {
                Dispose();
                return ValueTask.CompletedTask;
            }
        }
    }

    private static List<string> Drain(LiveListener listener)
    {
        var items = new List<string>();
        while (listener.Events.Reader.TryRead(out string? item))
            items.Add(item);
        return items;
    }
}
