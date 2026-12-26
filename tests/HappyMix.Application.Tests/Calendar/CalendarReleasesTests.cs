using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Media;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Calendar;
using HappyMix.Application.Groups;
using HappyMix.Application.Guilds;
using HappyMix.Application.Tests.Api;
using HappyMix.Application.Watch;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Calendar;

/// <summary>What comes out from watchlists: each person sees their own lists and their groups', and nobody else's.</summary>
public sealed class CalendarReleasesTests
{
    private const string January = "calendar/releases?from=2027-01-01&to=2027-01-31";
    private static readonly MediaRef Show = new("tvmaze", "1"), Anime = new("anilist", "2"), Film = new("tmdb", "3");

    [Fact]
    public async Task APersonalListIsSeenByItsOwnerOnly()
    {
        await using var fixture = await CreateAsync();
        await AddAsync(fixture, 0, PersonalWatchlist.IdFor(Member), Show, "Secret show");
        fixture.Dates.Dates[Show] = [Episode(1, 1, "2027-01-10T18:00:00Z")];

        var mine = Assert.Single(await GetAsync(fixture, Member));
        Assert.Equal(("Secret show", null), (mine.Title, Assert.Single(mine.Lists).Name));
        // Another member, an administrator, the bot's owner: rights open nobody's list.
        foreach (ulong other in new[] { Organizer, Admin, Owner, OwnerAndAdmin })
            Assert.Empty(await GetAsync(fixture, other));
        // Nor is it in the calendar everybody shares.
        var shared = await (await fixture.SignInAsync(Admin)).GetStringAsync(Base + "calendar?from=2027-01-01&to=2027-01-31");
        Assert.DoesNotContain("Secret show", shared, StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.Unauthorized, (await (await fixture.SignInAsync(null)).GetAsync(Base + January)).StatusCode);
        Assert.False((await (await fixture.SignInAsync(Outsider)).GetAsync(Base + January)).IsSuccessStatusCode);
    }

    [Fact]
    public async Task AGroupsListIsSeenByItsMembersUntilTheyLeave()
    {
        await using var fixture = await CreateAsync();
        var group = await GroupAsync(fixture, "Night shift");
        await AddAsync(fixture, Server, group, Show, "Group show");
        fixture.Dates.Dates[Show] = [Episode(1, 1, "2027-01-10T18:00:00Z")];
        Assert.Equal("Night shift", Assert.Single(Assert.Single(await GetAsync(fixture, Organizer)).Lists).Name);
        Assert.Empty(await GetAsync(fixture, Member));
        // Moderators may open the group's page, but its titles aren't theirs.
        Assert.Empty(await GetAsync(fixture, Admin));

        // Being invited isn't being in it.
        var (organizer, member) = (await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Member));
        await SendAsync(organizer, HttpMethod.Post, $"groups/{group}/invites", new GroupInvite(Member));
        Assert.Empty(await GetAsync(fixture, Member));
        await SendAsync(member, HttpMethod.Put, $"groups/{group}/invitation", new GroupAnswer(true));
        Assert.Single(await GetAsync(fixture, Member));
        await SendAsync(member, HttpMethod.Post, $"groups/{group}/leave", null);
        Assert.Empty(await GetAsync(fixture, Member));
        Assert.Single(await GetAsync(fixture, Organizer));
    }

    [Fact]
    public async Task ALinkedAccountSeesTheGroupsButNotThePersonalListOfTheOther()
    {
        await using var fixture = await CreateAsync();
        var group = await GroupAsync(fixture, "Night shift");
        await AddAsync(fixture, Server, group, Show, "Group show");
        await AddAsync(fixture, 0, PersonalWatchlist.IdFor(Organizer), Film, "Own film");
        fixture.Dates.Dates[Show] = [Episode(1, 1, "2027-01-10T18:00:00Z")];
        fixture.Dates.Dates[Film] = [Whole("2027-01-11")];
        Assert.True((await fixture.Sender.Send(new AdminLinkAccountsCommand(Server, Admin, Organizer, Member, LinkResolutions.None))).IsSuccess);
        Assert.Equal(["Group show"], (await GetAsync(fixture, Member)).Select(item => item.Title));
        Assert.Equal(["Group show", "Own film"], (await GetAsync(fixture, Organizer)).Select(item => item.Title));
    }

    [Fact]
    public async Task ATitleOnSeveralListsShowsOnceWithAllOfThem()
    {
        await using var fixture = await CreateAsync();
        var (first, second, dropped) = (await GroupAsync(fixture, "B group"), await GroupAsync(fixture, "A group"), await GroupAsync(fixture, "C group"));
        await AddAsync(fixture, Server, first, Show, "Show");
        await AddAsync(fixture, Server, second, Show, "Show");
        await AddAsync(fixture, 0, PersonalWatchlist.IdFor(Organizer), Show, "Show", WatchStatus.Watched);
        await AddAsync(fixture, Server, dropped, Show, "Show", WatchStatus.Dropped);
        await AddAsync(fixture, Server, dropped, Anime, "Dropped anime", WatchStatus.Dropped);
        fixture.Dates.Dates[Show] = [Episode(2, 1, "2027-01-10T18:00:00Z"), Episode(2, 2, "2027-01-17T18:00:00Z")];
        fixture.Dates.Dates[Anime] = [Whole("2027-01-10")];
        var releases = await GetAsync(fixture, Organizer);
        Assert.Equal([1, 2], releases.Select(item => item.First));
        Assert.All(releases, item => Assert.Equal([null, "A group", "B group"], item.Lists.Select(list => list.Name)));
        Assert.Equal(2, releases.Select(item => item.Id).Distinct().Count());
    }

    [Fact]
    public async Task EpisodesOfOneDayAreOneAndTimesAreInTheServersZone()
    {
        await using var fixture = await CreateAsync();
        var own = PersonalWatchlist.IdFor(Member);
        await AddAsync(fixture, 0, own, Show, "Show");
        await AddAsync(fixture, 0, own, Anime, "Anime");
        await AddAsync(fixture, 0, own, Film, "Film");
        fixture.Dates.Dates[Show] =
        [
            .. Enumerable.Range(1, 8).Select(number => new MediaRelease(3, number, new DateOnly(2027, 1, 5), null)), new MediaRelease(3, 10, new DateOnly(2027, 1, 5), null),
            new MediaRelease(4, null, new DateOnly(2027, 1, 20), null)
        ];
        // Half past eleven in the evening in London is the next day in Kyiv; the last one is in February there.
        fixture.Dates.Dates[Anime] = [Episode(null, 5, "2027-01-04T22:30:00Z"), Episode(null, 6, "2027-01-31T22:30:00Z")];
        fixture.Dates.Dates[Film] = [Whole("2027-01-05")];
        var releases = await GetAsync(fixture, Member);
        Assert.Equal([("Anime", 5, null, 5, 5), ("Film", 5, null, null, null), ("Show", 5, 3, 1, 8), ("Show", 5, 3, 10, 10), ("Show", 20, 4, null, null)],
            releases.Select(item => (item.Title, item.Date.Day, item.Season, item.First, item.Last)));
        // Only a day is known: no time is made up.
        Assert.Equal([true, false, false, false, false], releases.Select(item => item.At is not null));
        Assert.Equal(["anime", "film", "series"], releases.Select(item => item.Kind).Distinct());
    }

    [Fact]
    public async Task AnAnimeHasItsTranslatedTitle()
    {
        await using var fixture = await CreateAsync();
        var own = PersonalWatchlist.IdFor(Member);
        await AddAsync(fixture, 0, own, Anime, "Title");
        await AddAsync(fixture, 0, own, Show, "Show");
        fixture.Dates.Dates[Anime] = [Whole("2027-01-10")];
        fixture.Dates.Dates[Show] = [Whole("2027-01-11")];
        Assert.Equal([("Title", "Назва", null), ("Show", null, null)], (await GetAsync(fixture, Member)).Select(item => (item.Title, item.TitleUk, item.TitleRu)));
    }

    [Fact]
    public async Task WithoutAKnownDateThereIsNothing()
    {
        await using var fixture = await CreateAsync();
        var own = PersonalWatchlist.IdFor(Member);
        await AddAsync(fixture, 0, own, Show, "Never asked about");
        await AddAsync(fixture, 0, own, Anime, "No date yet");
        await fixture.Services.GetRequiredService<IWatchStore>().AddAsync(Item(0, own, null, "Only a name", WatchStatus.Planned));
        fixture.Dates.Dates[Anime] = [];
        Assert.Empty(await GetAsync(fixture, Member));
        var member = await fixture.SignInAsync(Member);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await member.GetAsync(Base + "calendar/releases?from=2027-01-01&to=2027-12-31")).StatusCode);
    }

    [Fact]
    public async Task OnlyTheJobAndAddingATitleAskForDates()
    {
        await using var fixture = await CreateAsync();
        var own = PersonalWatchlist.IdFor(Member);
        await AddAsync(fixture, 0, own, Show, "Show");
        await AddAsync(fixture, 0, PersonalWatchlist.IdFor(Admin), Show, "Show");
        await AddAsync(fixture, 0, own, Film, "Film", WatchStatus.Dropped);
        await GetAsync(fixture, Member);
        Assert.Empty(fixture.Dates.Learned);
        Assert.Empty(fixture.Dates.Renewed);
        await fixture.Sender.Send(new RenewReleaseDatesCommand());
        Assert.Equal([Show], fixture.Dates.Renewed);
        // An anime that the season pages know is added without asking its catalog.
        Assert.True((await fixture.Sender.Send(new AddWatchItemCommand(new GroupActor(Server, Member, false), own, "anime", Anime, null, null))).IsSuccess);
        Assert.Equal([Anime], fixture.Dates.Learned);
    }

    private static MediaRelease Episode(int? season, int number, string at) => new(season, number, null, DateTimeOffset.Parse(at, CultureInfo.InvariantCulture));
    private static MediaRelease Whole(string day) => new(null, null, DateOnly.Parse(day, CultureInfo.InvariantCulture), null);

    private static WatchItem Item(ulong guild, Guid list, MediaRef? title, string name, WatchStatus status) =>
        new(Guid.NewGuid(), guild, list, title?.Source switch { "anilist" => "anime", "tmdb" => "film", _ => "series" }, name, null, null, title?.Source, title?.ExternalId, status, 1, 1, null,
            Organizer, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, null);

    private static Task<WatchItem> AddAsync(ApiFixture fixture, ulong guild, Guid list, MediaRef title, string name, WatchStatus status = WatchStatus.Planned) =>
        fixture.Services.GetRequiredService<IWatchStore>().AddAsync(Item(guild, list, title, name, status));

    /// <summary>A group of <see cref="Organizer"/>.</summary>
    private static async Task<Guid> GroupAsync(ApiFixture fixture, string name) =>
        (await fixture.Sender.Send(new CreateGroupCommand(new GroupActor(Server, Organizer, true), name, null, [], []))).Value.GroupId!.Value;

    private static async Task<CalendarRelease[]> GetAsync(ApiFixture fixture, ulong user) =>
        (await (await fixture.SignInAsync(user)).GetFromJsonAsync<CalendarRelease[]>(Base + January, ApiJson.Options))!;

    private static async Task SendAsync(HttpClient client, HttpMethod method, string path, object? body)
    {
        using var request = new HttpRequestMessage(method, Base + path) { Content = body is null ? null : JsonContent.Create(body, options: ApiJson.Options) };
        var answer = await client.SendAsync(request);
        Assert.True(answer.IsSuccessStatusCode, $"{path}: {answer.StatusCode}");
    }
}
