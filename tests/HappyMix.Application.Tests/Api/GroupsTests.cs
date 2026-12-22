using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Groups;
using HappyMix.Application.Guilds;
using HappyMix.Application.Plan;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

/// <summary>The Groups pages through the API: who sees what, joining, games, watchlist, notifications and settings.</summary>
public sealed class GroupsTests
{
    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    private static Task<HttpResponseMessage> TryAsync(HttpClient client, HttpMethod method, string path, object? body = null) =>
        client.SendAsync(new HttpRequestMessage(method, Base + path) { Content = body is null ? null : JsonContent.Create(body, body.GetType(), options: ApiJson.Options) });

    private static async Task<T> SendAsync<T>(HttpClient client, HttpMethod method, string path, object? body = null)
    {
        var response = await TryAsync(client, method, path, body);
        Assert.True(response.IsSuccessStatusCode, $"{path}: {response.StatusCode} {await response.Content.ReadAsStringAsync()}");
        return response.StatusCode == HttpStatusCode.NoContent ? default! : (await response.Content.ReadFromJsonAsync<T>(ApiJson.Options))!;
    }

    /// <summary>A group organized by <see cref="Organizer"/>.</summary>
    private static async Task<(ApiFixture Fixture, HttpClient Organizer, HttpClient Member, Guid Id)> GroupAsync(bool open = true, string? game = null)
    {
        var fixture = await CreateAsync();
        // Only moderators may start groups until the server says otherwise, so the organizer gets theirs from one.
        var created = await fixture.Sender.Send(new CreateGroupCommand(new GroupActor(Server, Organizer, true), "Night shift", "Late games", [], game is null ? [] : [new GroupGameInput(game, game == "Dota 2" ? "570" : null)]));
        Assert.True(created.IsSuccess, created.IsFailure ? created.Error.Description : "");
        var id = created.Value.GroupId!.Value;
        if (open)
            await fixture.Sender.Send(new SetGroupOpenCommand(Actor(Organizer), id, true));
        return (fixture, await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Member), id);
    }

    private static async Task JoinAsync(ApiFixture fixture, HttpClient organizer, Guid id)
    {
        await SendAsync<GroupInvited>(organizer, HttpMethod.Post, $"groups/{id}/invites", new GroupInvite(Member));
        await SendAsync<GroupSaved>(await fixture.SignInAsync(Member), HttpMethod.Put, $"groups/{id}/invitation", new GroupAnswer(true));
    }

    [Fact]
    public async Task PeopleOutsideSeeOnlyTheCard()
    {
        var (fixture, _, member, id) = await GroupAsync(game: "Chess");
        await using var _f = fixture;
        var card = Assert.Single((await GetAsync<GroupList>(member, "groups")).Groups);
        Assert.Equal((GroupRelation.None, 1, 0), (card.Relation, card.MemberCount, card.Members.Count));
        var page = await GetAsync<GroupPage>(member, $"groups/{id}");
        Assert.False(page.CanSeeMembers || page.CanManage);
        Assert.Empty(page.Members);
        Assert.Null(page.Sharing);
        foreach (string part in new[] { "week", "stats", "watchlist", "notifications" })
            Assert.Equal(HttpStatusCode.NotFound, (await TryAsync(member, HttpMethod.Get, $"groups/{id}/{part}")).StatusCode);
    }

    [Fact]
    public async Task AskingToJoinReachesTheOrganizerAndCanBeTakenBack()
    {
        var (fixture, organizer, member, id) = await GroupAsync();
        await using var _f = fixture;
        await SendAsync<GroupSaved>(member, HttpMethod.Put, $"groups/{id}/request");
        Assert.Equal(1, Assert.Single((await GetAsync<GroupList>(organizer, "groups")).Groups).Asking);
        Assert.Equal([Member], (await GetAsync<GroupPage>(organizer, $"groups/{id}")).Asking);
        await SendAsync<GroupSaved>(member, HttpMethod.Delete, $"groups/{id}/request");
        Assert.Empty((await GetAsync<GroupPage>(organizer, $"groups/{id}")).Asking);
    }

    [Fact]
    public async Task InvitedPeopleJoinLeaveAndCanBeRemoved()
    {
        var (fixture, organizer, member, id) = await GroupAsync(open: false);
        await using var _f = fixture;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await TryAsync(organizer, HttpMethod.Post, $"groups/{id}/invites", new GroupInvite(Outsider))).StatusCode);
        await JoinAsync(fixture, organizer, id);
        Assert.Contains(Member, (await GetAsync<GroupPage>(member, $"groups/{id}")).Members);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await TryAsync(member, HttpMethod.Delete, $"groups/{id}/members/{Organizer}")).StatusCode);
        await SendAsync<GroupSaved>(member, HttpMethod.Post, $"groups/{id}/leave");
        await JoinAsync(fixture, organizer, id);
        await SendAsync<GroupSaved>(organizer, HttpMethod.Delete, $"groups/{id}/members/{Member}");
        Assert.DoesNotContain(Member, (await GetAsync<GroupPage>(organizer, $"groups/{id}")).Members);
    }

    [Fact]
    public async Task MembersSuggestGamesAndTheOrganizerAddsThem()
    {
        var (fixture, organizer, member, id) = await GroupAsync();
        await using var _f = fixture;
        await JoinAsync(fixture, organizer, id);
        await SendAsync<GroupSaved>(member, HttpMethod.Post, $"groups/{id}/games", new GroupGameEntry("Go", null, null, null));
        var suggested = await GetAsync<GroupPage>(organizer, $"groups/{id}");
        Assert.Empty(suggested.Games);
        await SendAsync<GroupSaved>(organizer, HttpMethod.Put, $"groups/{id}/suggestions/{Assert.Single(suggested.Suggestions).Id}", new GroupAnswer(true));
        var game = Assert.Single((await GetAsync<GroupPage>(member, $"groups/{id}")).Games);
        Assert.Equal("Go", game.Name);
        await SendAsync<object>(member, HttpMethod.Put, $"groups/{id}/games/{game.Id}/mark", new GameMark(GamePreference.Want));
        Assert.Equal([Member], Assert.Single((await GetAsync<GroupPage>(organizer, $"groups/{id}")).Games).Want);
    }

    [Fact]
    public async Task OnlyTheOrganizerChangesSettingsAndThePicture()
    {
        var (fixture, organizer, member, id) = await GroupAsync();
        await using var _f = fixture;
        await JoinAsync(fixture, organizer, id);
        var about = new GroupAbout("Later games", ["games", "Night"], false);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await TryAsync(member, HttpMethod.Put, $"groups/{id}/about", about)).StatusCode);
        await SendAsync<object>(organizer, HttpMethod.Put, $"groups/{id}/about", about);

        async Task<HttpStatusCode> UploadAsync(HttpClient client, byte[] data, string picture = "image")
        {
            var content = new ByteArrayContent(data);
            content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            return (await client.PutAsync(Base + $"groups/{id}/{picture}", content)).StatusCode;
        }
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3];
        Assert.Equal(HttpStatusCode.Forbidden, await UploadAsync(member, png));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await UploadAsync(organizer, "<svg/>"u8.ToArray()));
        Assert.Equal(HttpStatusCode.NoContent, await UploadAsync(organizer, png));

        var page = await GetAsync<GroupPage>(member, $"groups/{id}");
        Assert.Equal(("Later games", false), (page.Description, page.Open));
        Assert.Equal(2, page.Tags.Count);
        Assert.NotNull(page.ImageAt);
        Assert.Null(page.BackgroundAt);
        Assert.Equal(HttpStatusCode.NoContent, await UploadAsync(organizer, [.. png, 4], "background"));
        Assert.Equal([.. png, 4], await member.GetByteArrayAsync(Base + $"groups/{id}/background"));
        using (var picture = await member.GetAsync(Base + $"groups/{id}/image"))
        {
            Assert.Equal(png, await picture.Content.ReadAsByteArrayAsync());
            Assert.Contains("immutable", picture.Headers.CacheControl!.ToString());
        }
        await SendAsync<object>(organizer, HttpMethod.Delete, $"groups/{id}/image");
        page = await GetAsync<GroupPage>(member, $"groups/{id}");
        Assert.Null(page.ImageAt);
        Assert.NotNull(page.BackgroundAt);
        await SendAsync<GroupSaved>(organizer, HttpMethod.Delete, $"groups/{id}");
        Assert.Empty((await GetAsync<GroupList>(member, "groups")).Groups);
    }

    [Fact]
    public async Task TheWatchlistMovesOnEpisodeByEpisode()
    {
        var (fixture, organizer, member, id) = await GroupAsync();
        await using var _f = fixture;
        await JoinAsync(fixture, organizer, id);
        var list = await SendAsync<GroupWatchlist>(organizer, HttpMethod.Post, $"groups/{id}/watchlist", new NewWatchTitle("series", null, null, null, "Dark"));
        string path = $"groups/{id}/watchlist/{Assert.Single(list.Titles).Id}";
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await TryAsync(member, HttpMethod.Put, path, new WatchTitleChange(null, null, null, null, true, null))).StatusCode);
        await SendAsync<GroupWatchlist>(organizer, HttpMethod.Put, path, new WatchTitleChange(WatchStatus.Watching, 2, 3, "12:30", false, new WatchNotice(false, 1, "18:00")));
        var title = Assert.Single((await GetAsync<GroupWatchlist>(member, $"groups/{id}/watchlist")).Titles);
        Assert.Equal((WatchStatus.Watching, 2, 3, "12:30", 1, "18:00"), (title.Status, title.Season, title.Episode, title.StoppedAt, title.NoticeDelay, title.NoticeAt));
        title = Assert.Single((await SendAsync<GroupWatchlist>(organizer, HttpMethod.Put, path, new WatchTitleChange(null, null, null, null, true, null))).Titles);
        Assert.Equal((4, null), (title.Episode, title.StoppedAt));
        Assert.Empty((await SendAsync<GroupWatchlist>(organizer, HttpMethod.Delete, path)).Titles);
    }

    [Fact]
    public async Task EveryoneChoosesTheirMessagesAndOnlyTheOrganizerThePosts()
    {
        var (fixture, organizer, member, id) = await GroupAsync();
        await using var _f = fixture;
        await JoinAsync(fixture, organizer, id);
        var before = await GetAsync<GroupNotifications>(member, $"groups/{id}/notifications");
        Assert.Null(before.Posts);
        Assert.Equal(GroupMessageChoices.Default, before.Mine!.Choices);
        var mine = new GroupMessages(new GroupMessageChoices(30, false, true, false), true, EpisodeDeliveryMode.Off);
        await SendAsync<GroupMessages>(member, HttpMethod.Put, $"groups/{id}/notifications/mine", mine);
        Assert.Equal(mine, (await GetAsync<GroupNotifications>(member, $"groups/{id}/notifications")).Mine);
        Assert.Equal(mine.Choices, (await fixture.Sender.Send(new GetGroupMessageChoicesQuery(Server, id, Member))).Value);
        Assert.Equal(GroupMessageChoices.Default, (await fixture.Sender.Send(new GetGroupMessageChoicesQuery(Server, id, Organizer))).Value);

        await SendAsync<object>(organizer, HttpMethod.Put, $"groups/{id}/notifications/posts", new GroupPosts(new GroupChannelPosts(true, 900, "uk", 0, true, false, true), true, true, false));
        var after = await GetAsync<GroupNotifications>(organizer, $"groups/{id}/notifications");
        Assert.Equal((0, false, true, true, false), (after.Posts!.Channel.ReminderMinutes, after.Posts.Channel.Votes, after.Posts.Playing, after.Posts.Results, after.Posts.Weekly));
        Assert.Equal("votes", (await GetAsync<GroupNotifications>(member, $"groups/{id}/notifications")).ChannelName);
    }

    [Fact]
    public async Task TheWeekHasSevenDaysAndEveryMember()
    {
        var (fixture, organizer, _, id) = await GroupAsync();
        await using var _f = fixture;
        await JoinAsync(fixture, organizer, id);
        var week = await GetAsync<GroupWeek>(organizer, $"groups/{id}/week");
        Assert.Equal(7, week.Days.Count);
        Assert.All(week.Days, day => Assert.Equal([Member, Organizer], day.People.Select(person => person.UserId).Order()));
    }

    [Fact]
    public async Task TheWeekShowsDoNotDisturbAndDoesNotCountItAsFree()
    {
        var (fixture, organizer, _, id) = await GroupAsync();
        await using var _f = fixture;
        var week = await GetAsync<GroupWeek>(organizer, $"groups/{id}/week");
        var day = week.Days[2].Date;
        var spans = new[] { new HourSpan(18 * 60, 20 * 60, HourKind.Free), new HourSpan(20 * 60, 22 * 60, HourKind.DoNotDisturb) };
        using (var saved = await organizer.PutAsJsonAsync($"{Base}availability/days/{day:yyyy-MM-dd}", new { spans }, ApiJson.Options))
            Assert.True(saved.IsSuccessStatusCode, await saved.Content.ReadAsStringAsync());
        var shown = (await GetAsync<GroupWeek>(organizer, $"groups/{id}/week")).Days[2];
        Assert.Equal(spans, shown.People.Single(person => person.UserId == Organizer).Spans);
        Assert.Equal((1, 1, 0), (shown.FreeByHour[18], shown.FreeByHour[19], shown.FreeByHour[20]));
    }

    [Fact]
    public async Task StatsHaveAPagePerGameAndSayWhoDoesNotShare()
    {
        var (fixture, organizer, _, id) = await GroupAsync(game: "Dota 2");
        await using var _f = fixture;
        var pages = await GetAsync<GroupStatsPages>(organizer, $"groups/{id}/stats");
        var dota = Assert.Single(pages.Games);
        Assert.Equal((StatsGame.Dota2, StatCardState.NotShared), (dota.Game, Assert.Single(dota.Cards).State));
        Assert.Empty(dota.Matches);
    }

    [Fact]
    public void TheBestTimesAreEveningsWithTheMostPeople()
    {
        GroupDay Day(int day, params (int From, int To, int Free)[] runs) => new(new DateOnly(2027, 1, day), [],
            Enumerable.Range(0, 24).Select(hour => runs.FirstOrDefault(run => hour >= run.From && hour < run.To).Free).ToArray());
        var best = GroupWeeks.Best([Day(1, (18, 23, 2)), Day(2, (9, 12, 3), (19, 22, 3)), Day(3, (20, 21, 4)), Day(4, (0, 24, 1))]);
        Assert.Equal([new GroupBestTime(new DateOnly(2027, 1, 2), 19, 22, 3), new GroupBestTime(new DateOnly(2027, 1, 1), 19, 23, 2)], best);
    }

    [Fact]
    public void PairsCountOnlyGamesOnTheSameSide()
    {
        GroupMatch Match(string id, bool? won, params ulong[] users) => new(id, won, null, null, null, DateTimeOffset.UnixEpoch, 1800, null, null, false,
            users.Select(user => new GroupMatchPlayer(user, null, true, null, null, 1, 1, 1, [], 0)).ToArray());
        var pairs = GroupStatsPageHandler.Pairs([Match("a", true, 1, 2), Match("b", false, 2, 1, 3), Match("c", null, 1, 2)]);
        Assert.Equal(new StatPair(1, 2, 2, 1), pairs.Single(pair => pair is { First: 1, Second: 2 }));
        Assert.Equal(3, pairs.Count);
    }
}
