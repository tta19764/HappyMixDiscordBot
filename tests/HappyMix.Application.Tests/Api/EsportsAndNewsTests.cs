using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Coins;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class EsportsAndNewsTests
{
    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    [Fact]
    public async Task ABetChangesTheStakesAndTheBalance()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var off = await GetAsync<EsportsWeekPage>(client, "esports/cs2/week");
        Assert.Null(off.Balance);
        Assert.All(off.Series, series => Assert.Null(series.Bets));

        var coins = fixture.Services.GetRequiredService<ICoinStore>();
        await coins.SaveSettingsAsync(new CoinSettings(Server, true));
        await coins.AddAsync(Server, Member, 100, "activity", null, null, DateTimeOffset.UtcNow, false);
        async Task<HttpStatusCode> BetAsync(long series, long amount) =>
            (await client.PostAsJsonAsync(Base + "esports/cs2/bets", new BetInput(series, FakeEsports.Navi, amount), ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.NoContent, await BetAsync(FakeEsports.Coming, 30));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await BetAsync(FakeEsports.Coming, 300));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await BetAsync(FakeEsports.Played, 5));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await BetAsync(12345, 5));

        var week = await GetAsync<EsportsWeekPage>(client, "esports/cs2/week");
        Assert.Equal((70L, false), (week.Balance, week.Failed));
        Assert.Equal([FakeEsports.Played, FakeEsports.Coming], week.Series.Select(series => series.Id));
        var coming = week.Series[1];
        Assert.Equal((SeriesState.Scheduled, "Semifinal", true), (coming.State, coming.Stage, coming.Bets!.Open));
        Assert.Equal([new TeamStake(FakeEsports.Navi, 30, 1, 30), new TeamStake(FakeEsports.Faze, 0, null, 0)], coming.Bets.Teams);
        Assert.Equal(["https://twitch.tv/major"], coming.Streams);
        Assert.Null(week.Series[0].Bets);
        Assert.Empty((await GetAsync<EsportsWeekPage>(client, "esports/dota-2/week")).Series);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Base + "esports/chess/week")).StatusCode);
    }

    [Fact]
    public async Task ATeamHasItsResults()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var page = await GetAsync<EsportsTeams>(client, "esports/cs2/teams");
        Assert.Equal((FakeEsports.Navi, "Natus Vincere"), (page.Selected, page.Followed.Single().Name));
        var map = page.Recent.Single().Maps.Single();
        Assert.Equal(("Mirage", FakeEsports.Navi), (map.Name, map.WinnerId));
        Assert.Equal([13, 9], map.Rounds);
        Assert.Null((await GetAsync<EsportsTeams>(client, "esports/dota-2/teams")).Selected);

        // Only administrators read why the provider failed.
        fixture.Matches.Down = true;
        var failed = await GetAsync<EsportsTeams>(client, "esports/cs2/teams");
        Assert.Equal((true, null), (failed.Failed, failed.Reason));
        Assert.Equal("no token", (await GetAsync<EsportsWeekPage>(await fixture.SignInAsync(Admin), "esports/cs2/week")).Reason);
    }

    [Fact]
    public async Task NewsIsAddedFollowedAndChangedByItsOwner()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Organizer);
        var added = new NewsInput(570, "Dota 2", [NewsKind.PatchNotes]);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PostAsJsonAsync(Base + "news", added with { Kinds = [] }, ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync(Base + "news", added, ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PostAsJsonAsync(Base + "news", added, ApiJson.Options)).StatusCode);

        var game = (await GetAsync<NewsGame[]>(client, "news")).Single();
        Assert.Equal((570u, "general", false, true), (game.AppId, game.Channel, game.Follows, game.CanManage));
        Assert.Equal([Member], game.Followers);
        // A link that isn't a web address and a kind the channel doesn't get are left out.
        Assert.Equal(["Patch 1"], (await GetAsync<NewsFeed>(client, "news/posts")).Posts.Select(post => post.Title));

        var other = await fixture.SignInAsync(Member);
        Assert.False((await GetAsync<NewsGame[]>(other, "news")).Single().CanManage);
        var both = new NewsKindsInput([NewsKind.PatchNotes, NewsKind.Press]);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.PutAsJsonAsync(Base + "news/570/kinds", both, ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.DeleteAsync(Base + "news/570")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await other.PutAsJsonAsync(Base + "news/570/follow", new NewsFollowInput(false), ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(Base + "news/570/kinds", both, ApiJson.Options)).StatusCode);
        var posts = (await GetAsync<NewsFeed>(client, "news/posts")).Posts;
        Assert.Equal(["Review", "Patch 1"], posts.Select(post => post.Title));
        Assert.Equal(["PC Gamer", null], posts.Select(post => post.Source));
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(Base + "news/570")).StatusCode);
        Assert.Empty(await GetAsync<NewsGame[]>(client, "news"));
        Assert.Equal(["create Dota 2", "take 1", "delete"], fixture.News.Done);
    }

    [Fact]
    public async Task TournamentsOfFollowedTeamsHaveTheirGroupsAndPlayoffs()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        // The cup has no followed team; the Major's stages come in the order they are played.
        var major = (await GetAsync<EsportsStagesPage>(client, "esports/cs2/stages")).Tournaments.Single();
        Assert.Equal(["Group A", "Group B", "Playoffs"], major.Stages.Select(stage => stage.Name));
        Assert.Equal([FakeEsports.Navi], major.Teams);
        var group = major.Stages[0];
        Assert.Equal([(1, FakeEsports.Navi, 1, 0, 2, 1), (2, FakeEsports.Faze, 0, 1, 1, 2)], group.Table.Select(row => (row.Rank, row.Team.Id, row.Wins, row.Losses, row.MapsWon, row.MapsLost)));
        Assert.True(major.Stages[1] is { Failed: true, Table.Count: 0 });
        var rounds = major.Stages[2].Bracket.Single().Rounds;
        Assert.Equal(new BracketLink(FakeEsports.Played, false), rounds[1].Series.Single().After.Single());
        Assert.False((await GetAsync<EsportsStagesPage>(client, "esports/dota-2/stages")).Follows);

        fixture.Matches.Down = true;
        Assert.True(await GetAsync<EsportsStagesPage>(client, "esports/cs2/stages") is { Failed: true, Reason: null });
    }

    [Fact]
    public async Task TheNewsPageSaysWhichGamesSteamIsSilentAbout()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        await client.PostAsJsonAsync(Base + "news", new NewsInput(730, "Counter-Strike 2", [NewsKind.Press]), ApiJson.Options);
        fixture.News.Down = true;
        var feed = await GetAsync<NewsFeed>(client, "news/posts");
        Assert.Empty(feed.Posts);
        Assert.Equal(["Counter-Strike 2"], feed.Silent);
    }
}
