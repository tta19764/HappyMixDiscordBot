using HappyMix.Application.Abstractions.Dashboard;
using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Polls;
using HappyMix.Application.Events;
using HappyMix.Application.Guilds;
using HappyMix.Application.Plan;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

/// <summary>The Plan pages: events, votes and availability through the API.</summary>
public sealed class PlanTests
{
    private static HourSpan Free(int from, int to) => new(from * 60, to * 60, HourKind.Free);
    private static HourSpan Quiet(int from, int to) => new(from * 60, to * 60, HourKind.DoNotDisturb);
    private static readonly DayOfWeek[] Week = [DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday, DayOfWeek.Friday, DayOfWeek.Saturday, DayOfWeek.Sunday];

    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object? body = null)
    {
        var response = await client.SendAsync(new HttpRequestMessage(method, Base + path) { Content = body is null ? null : JsonContent.Create(body, body.GetType(), options: ApiJson.Options) });
        Assert.True(response.IsSuccessStatusCode, $"{path}: {response.StatusCode} {await response.Content.ReadAsStringAsync()}");
        return response.StatusCode == HttpStatusCode.NoContent ? default! : (await response.Content.ReadFromJsonAsync<T>(ApiJson.Options))!;
    }

    private static WeekInput WeekOf(params (DayOfWeek Day, HourSpan[] Spans)[] days) =>
        new(Week.Select(day => new WeekdayHours(day, days.FirstOrDefault(item => item.Day == day).Spans ?? [])).ToArray());

    [Fact]
    public void OverlapsKeepTheStrongerKindAndNeighboursMerge() => Assert.Equal([Free(8, 10), Quiet(10, 12), Free(12, 14)],
        HourSpans.Flatten([Free(8, 13), Quiet(10, 12), Free(13, 14), new HourSpan(9 * 60, 11 * 60, HourKind.Maybe)]));

    [Fact]
    public void StretchesThatGoOnAfterMidnightBecomeOneRange()
    {
        var week = new Dictionary<DayOfWeek, IReadOnlyList<HourSpan>>
        {
            [DayOfWeek.Friday] = [Free(20, 24)],
            [DayOfWeek.Saturday] = [Free(0, 2), Free(12, 24)],
            [DayOfWeek.Sunday] = [Free(0, 24)],
            [DayOfWeek.Monday] = [Free(0, 1)]
        };
        Assert.Equal(["Friday 20:00-02:00", "Saturday 12:00-00:00", "Sunday 00:00-00:00", "Monday 00:00-01:00"],
            HourSpans.Join(week).Select(range => $"{range.Day} {range.Start:HH:mm}-{range.End:HH:mm}"));
    }

    [Fact]
    public async Task TheUsualWeekComesBackAsItWasSaved()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var input = WeekOf((DayOfWeek.Friday, [Free(20, 24)]), (DayOfWeek.Saturday, [new HourSpan(0, 90, HourKind.Free), Quiet(23, 24)]), (DayOfWeek.Sunday, [Quiet(0, 8)]));
        var saved = await SendAsync<MyWeek>(client, HttpMethod.Put, "availability/week", input);
        foreach (var week in new[] { saved, await GetAsync<MyWeek>(client, "availability/week") })
            Assert.All(week.Days.Zip(input.Days), pair => Assert.Equal(pair.Second.Spans, pair.First.Spans));
        var weekly = (await fixture.Sender.Send(new GetWeeklyAvailabilityQuery(Server, Member))).Value;
        Assert.Equal((new TimeOnly(20, 0), new TimeOnly(1, 30)), (weekly.Single().Start, weekly.Single().End));
    }

    [Fact]
    public async Task OneDateCanDifferFromTheUsualWeekAndGoBack()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        await SendAsync<MyWeek>(client, HttpMethod.Put, "availability/week", new WeekInput(Week.Select(day => new WeekdayHours(day, [Free(18, 23)])).ToArray()));
        var days = await GetAsync<MyDays>(client, "availability/days");
        var date = days.Days[2].Date;
        Assert.False(days.Days[2].Changed);
        Assert.Equal([Free(18, 23)], days.Days[2].Spans);

        // The date says less than the usual day: the usual hours must stop counting everywhere.
        var changed = await SendAsync<DayHours>(client, HttpMethod.Put, $"availability/days/{date:yyyy-MM-dd}", new DayInput([Free(20, 21), Quiet(22, 23)]));
        Assert.True(changed.Changed);
        Assert.Equal([Free(20, 21), Quiet(22, 23)], changed.Spans);
        var board = await GetAsync<PlanBoard>(await fixture.SignInAsync(Admin), $"availability/board?date={date:yyyy-MM-dd}");
        Assert.Equal([Free(20, 21), Quiet(22, 23)], board.Rows.Single(row => row.UserId == Member).Spans);
        Assert.Equal([Free(18, 23)], (await GetAsync<MyDays>(client, "availability/days")).Days[3].Spans);

        var empty = await SendAsync<DayHours>(client, HttpMethod.Put, $"availability/days/{date:yyyy-MM-dd}", new DayInput([]));
        Assert.Equal((true, 0), (empty.Changed, empty.Spans.Count));
        var usual = await SendAsync<DayHours>(client, HttpMethod.Delete, $"availability/days/{date:yyyy-MM-dd}");
        Assert.False(usual.Changed);
        Assert.Equal([Free(18, 23)], usual.Spans);
    }

    [Fact]
    public async Task AnEventIsCreatedAnsweredConfirmedAndHandedOver()
    {
        await using var fixture = await CreateAsync();
        HttpClient organizer = await fixture.SignInAsync(Member), guest = await fixture.SignInAsync(Admin);
        var date = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(3);
        var input = new NewEvent(Guid.NewGuid(), null, [Admin, Owner, 77], "Scrims", null, date, "20:00", "22:30", null, EventRecurrence.Once, null, null);
        var created = await SendAsync<EventCreated>(organizer, HttpMethod.Post, "events", input);
        Assert.Equal(2, created.Invited);
        Assert.Null(Assert.Single(await GetAsync<PlanEvent[]>(guest, "events")).Mine);
        await SendAsync<object>(guest, HttpMethod.Put, $"events/{created.EventId}/dates/{date:yyyy-MM-dd}/answer", new EventAnswerInput(true));
        var row = Assert.Single(await GetAsync<PlanEvent[]>(organizer, "events"));
        Assert.Equal((true, 3), (row.IsOrganizer, row.Invited));
        Assert.Equal([Member, Admin], row.Going);
        await SendAsync<ChangedDates>(organizer, HttpMethod.Post, $"events/{created.EventId}/dates/{date:yyyy-MM-dd}/confirm");
        await SendAsync<object>(organizer, HttpMethod.Put, $"events/{created.EventId}/organizer", new EventOrganizer(Admin));
        var details = await GetAsync<PlanEventDetails>(guest, $"events/{created.EventId}");
        Assert.Equal((Admin, true, OccurrenceStatus.Confirmed), (details.OrganizerId, details.IsOrganizer, details.Date.Status));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await (await fixture.SignInAsync(Organizer)).GetAsync(Base + $"events/{created.EventId}")).StatusCode);
    }

    [Fact]
    public async Task AnEventFollowsItsGroupUntilItHasItsOwnChannel()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        string path = $"events/{Guid.NewGuid()}/notifications";
        Assert.False((await GetAsync<EventNotifications>(client, path)).State.Own);
        var posts = new EventChannelPosts(true, null, "en", 0, true);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PutAsJsonAsync(Base + path, posts, ApiJson.Options)).StatusCode);
        await SendAsync<object>(client, HttpMethod.Put, path + "?create=true", posts);
        var saved = (await GetAsync<EventNotifications>(client, path)).State;
        Assert.Equal((true, posts with { ChannelId = 60 }), (saved.Own, saved.Posts));
        await SendAsync<object>(client, HttpMethod.Delete, path);
        Assert.False((await GetAsync<EventNotifications>(client, path)).State.Own);
    }

    [Fact]
    public async Task AVoteIsStartedAnsweredAndEnded()
    {
        await using var fixture = await CreateAsync();
        HttpClient creator = await fixture.SignInAsync(Member), voter = await fixture.SignInAsync(Admin);
        var started = await SendAsync<VoteStarted>(creator, HttpMethod.Post, "votes",
            new NewVote(Guid.NewGuid(), PollPurpose.Choice, null, false, [Admin], "What now?", ["One", "Two"], null, false, false, 60, null, false));
        await SendAsync<object>(voter, HttpMethod.Put, $"votes/{started.PollId}/answer", new VoteAnswer([1]));
        var vote = Assert.Single((await GetAsync<PlanVotes>(voter, "votes")).Open);
        Assert.Equal((true, false), (vote.CanVote, vote.CanEnd));
        Assert.Equal([1], vote.Mine);
        Assert.Equal([Admin], vote.Options[1].Voters);
        Assert.Empty((await GetAsync<PlanVotes>(await fixture.SignInAsync(Owner), "votes")).Open);
        await SendAsync<object>(creator, HttpMethod.Post, $"votes/{started.PollId}/end");
        Assert.NotNull(Assert.Single((await GetAsync<PlanVotes>(voter, "votes")).Ended).EndedAt);
    }
}
