using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Groups;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class MyGamesTests
{
    private const string First = "76561198000000001", Second = "76561198000000002";

    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    private static async Task SendAsync(HttpClient client, HttpMethod method, string path, object? body = null)
    {
        using var request = new HttpRequestMessage(method, Base + path) { Content = body is null ? null : JsonContent.Create(body, options: ApiJson.Options) };
        using var answer = await client.SendAsync(request);
        Assert.True(answer.StatusCode == HttpStatusCode.NoContent, $"{path}: {(int)answer.StatusCode} {await answer.Content.ReadAsStringAsync()}");
    }

    private static SteamAccount Steam(string id, bool main = true, ulong user = Member) => new(user, id, true, DateTimeOffset.UtcNow, null) { IsMain = main };

    [Fact]
    public async Task ARemovedGameComesBackWithItsHours()
    {
        await using var fixture = await CreateAsync();
        var store = fixture.Services.GetRequiredService<IPlayerGameStore>();
        await store.SaveAsync(new PlayerGame(Member, "steam:570", "Dota 2", "steam", "570", GamePreference.Want, true, 6000, 120, DateTimeOffset.UtcNow));
        var client = await fixture.SignInAsync(Member);
        var game = Assert.Single((await GetAsync<MyGameList>(client, "me/games")).Games);
        Assert.Equal(("570", 6000, 120), (game.AppId, game.PlayedMinutes, game.RecentMinutes));

        await SendAsync(client, HttpMethod.Post, "me/games/remove", new MyGameKey(game.Key));
        Assert.Empty((await GetAsync<MyGameList>(client, "me/games")).Games);
        // Someone else can't bring it back, to their list or to mine.
        var other = await fixture.SignInAsync(Admin);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.PostAsJsonAsync(Base + "me/games/restore", new MyGameKey(game.Key), ApiJson.Options)).StatusCode);
        await SendAsync(client, HttpMethod.Post, "me/games/restore", new MyGameKey(game.Key));
        Assert.Equal(game, Assert.Single((await GetAsync<MyGameList>(client, "me/games")).Games));
    }

    [Fact]
    public async Task AddingAKnownGameOnlyChangesItsMark()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        await SendAsync(client, HttpMethod.Post, "me/games", new NewMyGame("Dota 2", GamePreference.Want, "570"));
        await SendAsync(client, HttpMethod.Post, "me/games", new NewMyGame("dota 2", GamePreference.Can));
        await SendAsync(client, HttpMethod.Put, "me/games/mark", new MyGameMark("steam:570", GamePreference.Wont));
        Assert.Equal(GamePreference.Wont, Assert.Single((await GetAsync<MyGameList>(client, "me/games")).Games).Preference);
    }

    [Fact]
    public async Task AGameThatDoesNotCountLosesItsTime()
    {
        await using var fixture = await CreateAsync();
        var now = DateTimeOffset.UtcNow;
        await fixture.Services.GetRequiredService<ILeaderboardStore>().AddGameTimeAsync(Member, "Wallpaper", now.AddMinutes(-1), now, 3);
        var client = await fixture.SignInAsync(Member);
        var played = Assert.Single((await GetAsync<MyPlay>(client, "me/play")).AllTime);
        Assert.True(played is { Name: "Wallpaper", OnSteam: true, OnDiscord: true });
        await SendAsync(client, HttpMethod.Put, "me/play/games", new PlayCounting("Wallpaper", false));
        var after = await GetAsync<MyPlay>(client, "me/play");
        Assert.Empty(after.AllTime);
        Assert.Equal("wallpaper", Assert.Single(after.NotCounted));
        await SendAsync(client, HttpMethod.Put, "me/play", new PlaySharing(false, true, false));
        Assert.Equal(new PlaySharing(false, true, false), (await GetAsync<MyPlay>(client, "me/play")).Sharing);
    }

    [Fact]
    public async Task UnlinkingOneSteamAccountKeepsTheOthersAndTheGames()
    {
        await using var fixture = await CreateAsync();
        var store = fixture.Services.GetRequiredService<IPlayerGameStore>();
        await store.SaveSteamAsync(Steam(First));
        await store.SaveSteamAsync(Steam(Second, false));
        await store.SaveAsync(new PlayerGame(Member, "steam:570", "Dota 2", "steam", "570", GamePreference.Want, true, 6000, null, DateTimeOffset.UtcNow));
        var client = await fixture.SignInAsync(Member);
        // An account that isn't theirs must not unlink everything.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.DeleteAsync(Base + "me/game-accounts/steam/1")).StatusCode);
        await SendAsync(client, HttpMethod.Put, $"me/game-accounts/steam/{Second}/label", new SteamLabel("Second one"));
        await SendAsync(client, HttpMethod.Delete, $"me/game-accounts/steam/{First}");
        var left = Assert.Single((await GetAsync<MyGameAccounts>(client, "me/game-accounts")).Steam);
        Assert.Equal((Second, "Second one", true), (left.Id, left.Label, left.IsMain));
        Assert.Single((await GetAsync<MyGameList>(client, "me/games")).Games);
        await SendAsync(client, HttpMethod.Delete, $"me/game-accounts/steam/{Second}");
        Assert.Empty((await GetAsync<MyGameList>(client, "me/games")).Games);
    }

    [Fact]
    public async Task SteamFromDiscordIsAddedNextToTheMainAccount()
    {
        await using var fixture = await CreateAsync();
        await fixture.Services.GetRequiredService<IPlayerGameStore>().SaveSteamAsync(Steam(First));
        await fixture.Services.GetRequiredService<IUserProfileStore>().SaveAsync(new UserProfile(Member, "member", null, null, new DiscordSteamConnection(Second, "On Discord", true), true, DateTimeOffset.UtcNow));
        var client = await fixture.SignInAsync(Member);
        Assert.True((await GetAsync<MyGameAccounts>(client, "me/game-accounts")).Discord is { Checked: true, SteamName: "On Discord", SteamLinked: false });
        await SendAsync(client, HttpMethod.Post, "me/game-accounts/steam/from-discord");
        var after = await GetAsync<MyGameAccounts>(client, "me/game-accounts");
        Assert.True(after.Discord.SteamLinked);
        Assert.Equal([(First, true), (Second, false)], after.Steam.Select(account => (account.Id, account.IsMain)));
    }

    [Fact]
    public async Task OwnMatchesShowOnlyWhileStatsAreShared()
    {
        await using var fixture = await CreateAsync();
        await fixture.Services.GetRequiredService<IPlayerGameStore>().SaveSteamAsync(Steam(First));
        var stats = fixture.Services.GetRequiredService<IGameStatsStore>();
        await stats.SaveMatchesAsync([new PlayerMatch(Member, StatsGame.Dota2, "1", DateTimeOffset.UtcNow.AddHours(-3), 2400, true, "Lina", null, 9, 2, 11)]);
        var client = await fixture.SignInAsync(Member);
        var off = await GetAsync<MyStatsPages>(client, "me/stats");
        Assert.True(off is { Shares: false, Games.Count: 0, Accounts.Count: 1 });

        await stats.SetSharingAsync(Member, true, DateTimeOffset.UtcNow);
        var page = (await GetAsync<MyStatsPages>(client, "me/stats")).Games.Single(game => game.Game == StatsGame.Dota2);
        Assert.Equal(StatCardState.Waiting, Assert.Single(page.Cards).State);
        var match = Assert.Single(page.Matches);
        Assert.Equal((true, Member, "Lina"), (match.Won, Assert.Single(match.Players).UserId, match.Players[0].Pick));
        // The last shown account hidden: nothing is shared any more.
        await SendAsync(client, HttpMethod.Put, $"me/stats/accounts/{First}", new StatsAccountChoice(false));
        Assert.False((await GetAsync<MyStatsPages>(client, "me/stats")).Shares);
    }
}
