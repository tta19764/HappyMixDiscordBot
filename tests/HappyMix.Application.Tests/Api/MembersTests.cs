using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Activity;
using HappyMix.Application.Home;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class MembersTests
{
    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    [Fact]
    public async Task EveryoneIsListedWithWhoIsOnlineFirst()
    {
        await using var fixture = await CreateAsync();
        var page = await GetAsync<ServerMembers>(await fixture.SignInAsync(Organizer), "members");
        Assert.True(page.ReadsPresence);
        Assert.Equal((Member, PresenceState.Online), (page.Members[0].UserId, page.Members[0].Presence));
        Assert.True(page.Members.Single(member => member.UserId == Admin).Administrator);
        Assert.DoesNotContain(page.Members, member => member.UserId == Outsider);
    }

    [Fact]
    public async Task ACardHasTheMostPlayedGameUnlessItIsKeptPrivateAndRecentActivity()
    {
        await using var fixture = await CreateAsync();
        var played = fixture.Services.GetRequiredService<ILeaderboardStore>();
        // Whole seconds: time over midnight is kept in two parts, which are rounded.
        var now = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        foreach (ulong user in new[] { Member, Organizer })
        {
            await played.AddGameTimeAsync(user, "Dota 2", now.AddDays(-90), now.AddDays(-90).AddHours(3));
            await played.AddGameTimeAsync(user, "Rust", now.AddDays(-1), now.AddDays(-1).AddHours(1));
        }
        await fixture.Services.GetRequiredService<IPlayTimelineStore>().SaveSettingsAsync(new PlaySettings(Organizer, Share: false));
        await fixture.Services.GetRequiredService<IActivityStore>().AddMessageAsync(Server, Member, 50, now);

        var members = (await GetAsync<ServerMembers>(await fixture.SignInAsync(Admin), "members")).Members;
        var one = members.Single(member => member.UserId == Member);
        Assert.Equal(("Dota 2", 10800, 1), (one.Favorite!.Name, one.Favorite.Seconds, one.Messages));
        Assert.Null(members.Single(member => member.UserId == Organizer).Favorite);
    }

    [Fact]
    public async Task GamesOfEveryoneAreOnePerNameWithTheMostWantedFirst()
    {
        await using var fixture = await CreateAsync();
        var store = fixture.Services.GetRequiredService<IPlayerGameStore>();
        Task Save(ulong user, string key, string name, string? app, GamePreference preference) =>
            store.SaveAsync(new PlayerGame(user, key, name, app is null ? null : "steam", app, preference, false, null, null, DateTimeOffset.UtcNow));
        await Save(Member, "steam:570", "Dota 2", "570", GamePreference.Want);
        await Save(Organizer, "name:dota 2", "dota 2", null, GamePreference.Want);
        await Save(Member, "steam:730", "Counter-Strike 2", "730", GamePreference.Can);
        await Save(Outsider, "steam:10", "Counter-Strike", "10", GamePreference.Want);
        var client = await fixture.SignInAsync(Member);

        var wanted = await GetAsync<MembersGames>(client, "members/games");
        var dota = Assert.Single(wanted.Games);
        Assert.Equal(("Dota 2", 1), (dota.Name, wanted.Total));
        Assert.Equal([Member, Organizer], dota.Want.Order());
        Assert.Contains("/570/", dota.ImageUrl, StringComparison.Ordinal);
        Assert.Equal("Counter-Strike 2", Assert.Single((await GetAsync<MembersGames>(client, "members/games?all=true&search=strike")).Games).Name);
    }

    [Fact]
    public async Task BirthdaysHaveNoYearOfOthers()
    {
        await using var fixture = await CreateAsync();
        var (viewer, owner) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer));
        await owner.PutAsJsonAsync(Base + "me/birthday", new BirthdayInput(5, 7, 1990), ApiJson.Options);
        await viewer.PutAsJsonAsync(Base + "me/birthday", new BirthdayInput(5, 8, 1991), ApiJson.Options);
        var list = await GetAsync<MemberBirthday[]>(viewer, "members/birthdays");
        Assert.Null(list.Single(row => row.UserId == Organizer).Birthday.Year);
        Assert.Equal(1991, list.Single(row => row.UserId == Member).Birthday.Year);
    }

    [Fact]
    public async Task TheLeaderboardHasPlacesAndTheWinnersOfPastWeeks()
    {
        await using var fixture = await CreateAsync();
        var activity = fixture.Services.GetRequiredService<IActivityStore>();
        await activity.AddMessageAsync(Server, Member, 50, DateTimeOffset.UtcNow);
        await activity.AddMessageAsync(Server, Organizer, 50, DateTimeOffset.UtcNow);
        await activity.AddMessageAsync(Server, Organizer, 50, DateTimeOffset.UtcNow);
        var week = new DateOnly(2026, 11, 30);
        await fixture.Services.GetRequiredService<ILeaderboardStore>().AwardAsync(new MemberTitle(Server, Admin, "DotaWinrate", week, "60/20", DateTimeOffset.UtcNow));

        var board = await GetAsync<LeaderboardView>(await fixture.SignInAsync(Member), "leaderboard");
        var messages = board.Boards.Single(item => item.Kind == LeaderboardKind.Messages).AllTime;
        Assert.Equal((2, Organizer, 2), (messages.People, messages.Top[0].UserId, messages.Mine!.Place));
        var winners = Assert.Single(board.Winners);
        Assert.Equal((week, new LeaderboardTitle(LeaderboardKind.DotaWinrate, Admin, 60)), (winners.Start, Assert.Single(winners.Titles)));
    }
}
