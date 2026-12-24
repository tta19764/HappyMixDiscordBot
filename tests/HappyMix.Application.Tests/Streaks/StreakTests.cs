using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Streaks;
using HappyMix.Application.Guilds;
using HappyMix.Application.Streaks;
using HappyMix.Application.Tests.Api;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Streaks;

/// <summary>Keeps what it was told; it "sends" messages with growing ids.</summary>
public sealed class FakeStreakNotifier : IStreakNotifier
{
    public bool Offline { get; set; }
    public List<(string Name, int Days)> Reminded { get; } = [];
    public List<(ulong Message, int Days)> Finished { get; } = [];
    public List<ulong> Removed { get; } = [];

    public Task<StreakDelivery> RemindAsync(Streak streak, int days, DateOnly day, CancellationToken cancellationToken)
    {
        if (Offline)
            return Task.FromResult(new StreakDelivery(true));
        Reminded.Add((streak.Name, days));
        return Task.FromResult(new StreakDelivery(false, new StreakMessage(5, (ulong)Reminded.Count)));
    }

    public Task DoneAsync(Streak streak, int days, CancellationToken cancellationToken)
    {
        Finished.Add((streak.Message!.MessageId, days));
        return Task.CompletedTask;
    }

    public Task RemoveAsync(Streak streak, CancellationToken cancellationToken)
    {
        if (streak.Message is { } message)
            Removed.Add(message.MessageId);
        return Task.CompletedTask;
    }
}

public sealed class StreakTests
{
    private static readonly DateOnly Friday = new(2026, 12, 25);
    private static readonly TimeZoneInfo Kyiv = LocalTimes.FindZone("Europe/Kyiv")!;
    private static readonly Streak TikTok = new(Guid.NewGuid(), Server, Member, "TikTok", 18 * 60, 60, StreakTarget.Message, null, true, 40, Friday.AddDays(-3));
    private static readonly StreakInput Input = new(" TikTok  with Anna ", 0, 60, StreakTarget.Message, null, true, 12);

    [Theory]
    [InlineData("", 0)]
    [InlineData("1", 1)]
    [InlineData("1 2 3", 43)]
    [InlineData("0 1 2 3", 44)]
    [InlineData("0 1 3", 2)]
    [InlineData("2 3", 0)]
    [InlineData("0 2 3", 1)]
    public void DaysInARowEndTodayOrYesterdayAndGoOnFromWhatTheMemberSaid(string back, int days) => Assert.Equal(days, StreakRules.Days(TikTok,
        back.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(ago => Friday.AddDays(-int.Parse(ago, System.Globalization.CultureInfo.InvariantCulture))).ToHashSet(), Friday));

    [Fact]
    public void ANewStreakHasTheDaysThatTheMemberSaid()
    {
        var added = TikTok with { StartDay = Friday };
        Assert.Equal(40, StreakRules.Days(added, new HashSet<DateOnly>(), Friday));
        Assert.Equal(41, StreakRules.Days(added, new HashSet<DateOnly> { Friday }, Friday));
        // The first day passed without it.
        Assert.Equal(0, StreakRules.Days(added, new HashSet<DateOnly>(), Friday.AddDays(1)));
    }

    [Theory]
    [InlineData(17, 59, null, 60, false)]
    [InlineData(18, 0, null, 60, true)]
    // Yesterday's reminder doesn't count for today.
    [InlineData(18, 0, -1200, 60, true)]
    [InlineData(18, 40, -40, 60, false)]
    [InlineData(19, 0, -60, 60, true)]
    [InlineData(23, 0, -300, 0, false)]
    [InlineData(0, 5, -20, 15, false)]
    public void RemindersStartAtTheFirstTimeAndRepeatUntilMidnight(int hour, int minute, int? reminded, int every, bool due)
    {
        var now = LocalTimes.ToInstant(Friday.ToDateTime(new TimeOnly(hour, minute)), Kyiv);
        Assert.Equal(due, StreakRules.IsDue(TikTok with { Every = every, RemindedAt = reminded is { } ago ? now.AddMinutes(ago) : null }, now, Kyiv));
    }

    [Fact]
    public async Task AStreakIsAddedMarkedChangedAndRemovedByItsOwnerOnly()
    {
        await using var fixture = await CreateAsync();
        var (owner, other) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Admin));
        await OkAsync(owner.PostAsJsonAsync(Base + "streaks", Input, ApiJson.Options));
        var page = await PageAsync(owner);
        var streak = Assert.Single(page.Streaks);
        Assert.Equal(("TikTok with Anna", 12, false, 7), (streak.Name, streak.Days, streak.DoneToday, streak.Week.Count));
        Assert.Equal([page.Today], streak.Week.Where(day => day.CanMark).Select(day => day.Day));
        Assert.Empty((await PageAsync(other)).Streaks);

        string path = Base + $"streaks/{streak.Id}", today = $"{path}/days/{page.Today:yyyy-MM-dd}";
        await RefusedAsync(other.PutAsync(today, null));
        await RefusedAsync(other.PutAsJsonAsync(path, Input, ApiJson.Options));
        await RefusedAsync(other.DeleteAsync(path));
        await RefusedAsync(owner.PutAsync($"{path}/days/{page.Today.AddDays(1):yyyy-MM-dd}", null));
        await RefusedAsync(owner.PutAsync($"{path}/days/{page.Today.AddDays(-1):yyyy-MM-dd}", null));
        await OkAsync(owner.PutAsync(today, null));
        await OkAsync(owner.PutAsync(today, null));
        streak = Assert.Single((await PageAsync(owner)).Streaks);
        Assert.Equal((13, true), (streak.Days, streak.DoneToday));

        // The same days: only the name changes, today stays done.
        await OkAsync(owner.PutAsJsonAsync(path, Input with { Name = "Snapchat", Enabled = false }, ApiJson.Options));
        streak = Assert.Single((await PageAsync(owner)).Streaks);
        Assert.Equal(("Snapchat", 13, true, false), (streak.Name, streak.Days, streak.DoneToday, streak.Enabled));
        await OkAsync(owner.PutAsJsonAsync(path, Input with { Days = 99 }, ApiJson.Options));
        Assert.Equal(100, Assert.Single((await PageAsync(owner)).Streaks).Days);
        await OkAsync(owner.DeleteAsync(today));
        Assert.Equal(99, Assert.Single((await PageAsync(owner)).Streaks).Days);
        await OkAsync(owner.DeleteAsync(path));
        Assert.Empty((await PageAsync(owner)).Streaks);
        await RefusedAsync(owner.PutAsync(today, null));
    }

    [Fact]
    public async Task WrongStreaksAreRefused()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        foreach (var input in new[] { Input with { Name = "  " }, Input with { Every = 7 }, Input with { FirstAt = 1440 }, Input with { Days = -1 },
                     Input with { Target = StreakTarget.Channel }, Input with { Target = StreakTarget.Channel, ChannelId = 12345 } })
            Assert.False((await client.PostAsJsonAsync(Base + "streaks", input, ApiJson.Options)).IsSuccessStatusCode);
        Assert.Empty((await PageAsync(client)).Streaks);
        for (int count = 0; count < StreakRules.Most; count++)
            await OkAsync(client.PostAsJsonAsync(Base + "streaks", Input, ApiJson.Options));
        await RefusedAsync(client.PostAsJsonAsync(Base + "streaks", Input, ApiJson.Options));
    }

    [Fact]
    public async Task RemindersComeUntilTheDayIsDone()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var bot = fixture.StreakNotifier;
        await OkAsync(client.PostAsJsonAsync(Base + "streaks", Input, ApiJson.Options));
        await OkAsync(client.PostAsJsonAsync(Base + "streaks", Input with { Name = "Off", Enabled = false }, ApiJson.Options));
        var remind = new RemindStreaksCommand("Europe/Kyiv");
        bot.Offline = true;
        Assert.Equal(0, (await fixture.Sender.Send(remind)).Value);
        bot.Offline = false;
        Assert.Equal(1, (await fixture.Sender.Send(remind)).Value);
        // The next one is an hour away.
        Assert.Equal(0, (await fixture.Sender.Send(remind)).Value);
        Assert.Equal([("TikTok with Anna", 12)], bot.Reminded);

        var page = await PageAsync(client);
        var id = page.Streaks[0].Id;
        Assert.True((await fixture.Sender.Send(new MarkStreakCommand(null, Admin, id, page.Today, true, "Europe/Kyiv"))).IsFailure);
        Assert.Equal(13, (await fixture.Sender.Send(new MarkStreakCommand(null, Member, id, page.Today, true, "Europe/Kyiv"))).Value);
        Assert.Equal([(1UL, 13)], bot.Finished);

        var store = (IStreakStore)fixture.Services.GetService(typeof(IStreakStore))!;
        await store.SetRemindedAsync(id, null, null);
        Assert.Equal(0, (await fixture.Sender.Send(remind)).Value);
        // It wasn't done after all.
        await OkAsync(client.DeleteAsync(Base + $"streaks/{id}/days/{page.Today:yyyy-MM-dd}"));
        Assert.Equal(1, (await fixture.Sender.Send(remind)).Value);
        await OkAsync(client.DeleteAsync(Base + $"streaks/{id}"));
        Assert.Equal([2UL], bot.Removed);
        Assert.Equal(0, (await fixture.Sender.Send(remind)).Value);
    }

    private static async Task<StreaksPage> PageAsync(HttpClient client) => (await client.GetFromJsonAsync<StreaksPage>(Base + "streaks", ApiJson.Options))!;

    private static async Task OkAsync(Task<HttpResponseMessage> answer) => Assert.Equal(HttpStatusCode.NoContent, (await answer).StatusCode);

    private static async Task RefusedAsync(Task<HttpResponseMessage> answer) => Assert.Equal(HttpStatusCode.UnprocessableEntity, (await answer).StatusCode);
}
