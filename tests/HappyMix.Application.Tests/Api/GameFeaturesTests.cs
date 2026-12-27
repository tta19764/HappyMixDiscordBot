using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Groups;
using HappyMix.Application.Phasmophobia;
using HappyMix.Application.Stats;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class GameFeaturesTests
{
    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    [Fact]
    public async Task TheServersStatsShowOnlyThoseWhoShare()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var store = fixture.Services.GetRequiredService<IGameStatsStore>();
        await store.SaveMatchesAsync([new PlayerMatch(Member, StatsGame.Dota2, "1", DateTimeOffset.UtcNow.AddDays(-1), 1800, true, "Axe", null, 5, 1, 9)]);
        var page = await GetAsync<ServerStatsPage>(client, "games/stats/dota2");
        Assert.Equal((0, false, false, true), (page.Sharing, page.YouShare, page.Linked, page.Enabled));
        Assert.Empty(page.Page.Cards);
        Assert.Empty(page.Page.Matches);
        Assert.False((await GetAsync<ServerStatsPage>(client, "games/stats/lol")).Enabled);
    }

    [Fact]
    public async Task TheMetaIsByRoleAndFallsBackToLanes()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var meta = await GetAsync<DotaMetaPage>(client, "games/dota2/meta?position=2&rank=legendAncient&patch=lastWeek");
        Assert.Equal((true, 2, MetaRank.LegendAncient, MetaPatch.LastWeek, false), (meta.ByRole, meta.Position, meta.Rank, meta.Patch, meta.Failed));
        // The proven hero is above the one with a few lucky games.
        Assert.Equal(["Nature's Prophet", "Anti-Mage"], meta.Heroes!.Select(hero => hero.Name));
        Assert.Contains("Nature%27s", meta.Heroes![0].ProTracker, StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(Base + "games/dota2/meta?position=6")).StatusCode);

        fixture.Meta.Down = true;
        var lanes = await GetAsync<DotaMetaPage>(client, "games/dota2/meta?position=3");
        Assert.True(lanes.Failed);
        Assert.Null(lanes.Reason);
        Assert.Null(lanes.Heroes);
        Assert.Equal("Shadow Fiend", lanes.Lanes.Single().Heroes.Single().Name);
        Assert.Equal("STRATZ is down.", (await GetAsync<DotaMetaPage>(await fixture.SignInAsync(Admin), "games/dota2/meta?position=3")).Reason);
    }

    [Fact]
    public async Task CombosAreFoundByRolesAndHeroesAndKeptWhenStratzIsDown()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var pairs = await GetAsync<HeroCombosPage>(client, "games/dota2/combos");
        Assert.Equal((true, false, false, 3), (pairs.Enabled, pairs.Estimated, pairs.Failed, pairs.Heroes.Count));
        Assert.Equal(["Faceless Void", "Invoker"], pairs.Combos[0].Heroes.Select(hero => hero.Name));
        Assert.Equal((58, 2000, null), (pairs.Combos[0].WinRate, pairs.Combos[0].Games, pairs.Combos[0].Lane));

        var safe = Assert.Single((await GetAsync<HeroCombosPage>(client, "games/dota2/combos?roles=1&roles=5")).Combos);
        Assert.Equal([("Faceless Void", 1), ("Lion", 5)], safe.Heroes.Select(hero => (hero.Name, hero.Position)));
        Assert.Equal(new ComboLane(50, 30, 1000), safe.Lane);
        // One of the two pairs wins less than half of its games.
        Assert.Single((await GetAsync<HeroCombosPage>(client, "games/dota2/combos?heroes=74")).Combos);
        Assert.Equal(2, (await GetAsync<HeroCombosPage>(client, "games/dota2/combos?heroes=74&losing=true")).Combos.Count);
        var three = await GetAsync<HeroCombosPage>(client, "games/dota2/combos?size=3");
        Assert.True(three.Estimated);
        Assert.Equal(3, Assert.Single(three.Combos).Heroes.Count);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(Base + "games/dota2/combos?size=6")).StatusCode);
        Assert.Equal(1, fixture.Meta.PairsAsked);

        fixture.Meta.Down = true;
        var down = await GetAsync<HeroCombosPage>(client, "games/dota2/combos?rank=divineImmortal");
        Assert.Equal((true, true, null, 0), (down.Enabled, down.Failed, down.Reason, down.Combos.Count));
        Assert.Equal("STRATZ is down.", (await GetAsync<HeroCombosPage>(await fixture.SignInAsync(Admin), "games/dota2/combos?rank=divineImmortal")).Reason);
    }

    [Fact]
    public async Task MembersPostCombosWhereTheyMayWrite()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var list = new ComboPostInput(50, 2, [], [], MetaRank.All, ComboSort.WinRate, false, null, 5);
        async Task<HttpStatusCode> PostAsync(ComboPostInput input) => (await client.PostAsJsonAsync(Base + "games/dota2/combos/posts", input, ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.NoContent, await PostAsync(list));
        Assert.Equal(HttpStatusCode.NoContent, await PostAsync(list with { Heroes = [41, 74], Losing = true, Games = 100, Count = 1 }));
        Assert.Equal([2, 1], fixture.Combos.Posts.Select(post => post.Combos.Count));
        Assert.All(fixture.Combos.Posts, post => Assert.Equal((50ul, Member), (post.ChannelId, post.UserId)));
        // Another channel, nothing to post, and too many at once.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PostAsync(list with { ChannelId = 51 }));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PostAsync(list with { Heroes = [999] }));
        Assert.Equal(HttpStatusCode.BadRequest, await PostAsync(list with { Count = 11 }));
        Assert.Equal(2, fixture.Combos.Posts.Count);
        fixture.Combos.Answer = ComboPosted.TooSoon;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PostAsync(list));
    }

    [Fact]
    public async Task MembersSeeFaceitAndPostTheirMaps()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var store = fixture.Services.GetRequiredService<IGameStatsStore>();
        const string steam = "76561198071723795";
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        await fixture.Services.GetRequiredService<HappyMix.Application.Abstractions.Players.IPlayerGameStore>().SaveSteamAsync(new(Member, steam, true, DateTimeOffset.UtcNow, null));
        var card = new Cs2Profile("f-1", "mem ber", 8, 1600, 200, 52, 1.1, 45, [new Cs2Map("Mirage", 100, 60)]) { EloHistory = [new EloPoint(today.AddDays(-8), 1570), new EloPoint(today, 1600)] };
        await store.SaveCachedAsync(new CachedStats(Member, StatsGame.Cs2, StatsStatus.Ok, System.Text.Json.JsonSerializer.Serialize(card, HappyMix.Application.Stats.GameStats.Json), DateTimeOffset.UtcNow) { SteamId = steam });
        Assert.Empty((await GetAsync<FaceitPage>(client, "games/cs2/faceit")).Players);
        Assert.Empty((await GetAsync<FaceitTeam>(client, $"games/cs2/faceit/maps?members={Member}")).Maps);

        await store.SetSharingAsync(Member, true, DateTimeOffset.UtcNow);
        var player = Assert.Single((await GetAsync<FaceitPage>(client, "games/cs2/faceit")).Players);
        Assert.Equal((Member, 1600, 1531, 1751, 30), (player.UserId, player.Elo, player.LevelFrom, player.LevelTo, player.Week));
        Assert.Equal("https://www.faceit.com/en/players/mem%20ber", player.Url);
        Assert.Equal((2, 30), (player.History.Count, player.Month));
        var team = await GetAsync<FaceitTeam>(client, $"games/cs2/faceit/maps?members={Member}&members={Admin}");
        Assert.Equal((1600, "Mirage", 2), (team.Elo, team.Maps[0].Name, team.Marked));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(Base + "games/cs2/faceit/maps")).StatusCode);

        async Task<HttpStatusCode> PostAsync(FaceitMapsPostInput input) => (await client.PostAsJsonAsync(Base + "games/cs2/faceit/maps/posts", input, ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.NoContent, await PostAsync(new(50, [Member])));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PostAsync(new(51, [Member])));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PostAsync(new(50, [Admin])));
        Assert.Equal(HttpStatusCode.BadRequest, await PostAsync(new(50, [1, 2, 3, 4, 5, 6])));
        Assert.Equal(Member, Assert.Single(fixture.FaceitPosts.Posts).Team.Single().UserId);

        // Seasons: this one opens by itself with ten matches, and an earlier one or all time when asked.
        var current = FaceitSeasons.Current(DateTimeOffset.UtcNow);
        var before = FaceitSeasons.Before(current)!;
        FaceitMatch Match(FaceitSeason season, int number, bool won) => new(Member, steam, $"{season.Number}-{number}", 1, season.StartsAt.AddMinutes(number), won, "de_nuke", 20, 10, 5, 2, 90, 50, 20, 13, 7);
        await store.SaveFaceitMatchesAsync([.. Enumerable.Range(1, 9).Select(number => Match(current, number, true)), .. Enumerable.Range(1, 4).Select(number => Match(before, number, number > 2))]);
        await store.SaveFaceitReadingAsync(new FaceitReading(Member, steam, "f-1", DateTimeOffset.UtcNow, 200, current.StartsAt, FaceitSeasons.All[0].StartsAt, true));
        Assert.Null((await GetAsync<FaceitPage>(client, "games/cs2/faceit")).Season!.Chosen);
        await store.SaveFaceitMatchesAsync([Match(current, 10, false)]);
        var page = await GetAsync<FaceitPage>(client, "games/cs2/faceit");
        Assert.Equal((current.Number, false), (page.Season!.Chosen, page.Season.Reading));
        Assert.Equal((10, 90, 90), (page.Players[0].Matches, page.Players[0].WinRate, page.Players[0].DamagePerRound));
        Assert.Equal((before.Number, 4, 50), (page.Players[0].Before!.Season, page.Players[0].Before!.Games, page.Players[0].Before!.WinRate));
        var older = await GetAsync<FaceitPage>(client, $"games/cs2/faceit?season={before.Number}");
        Assert.Equal((before.Number, 4, null), (older.Season!.Chosen, older.Players[0].Matches, older.Players[0].Week));
        Assert.Equal((null, 200), ((await GetAsync<FaceitPage>(client, "games/cs2/faceit?season=all")).Season!.Chosen, (await GetAsync<FaceitPage>(client, "games/cs2/faceit?season=all")).Players[0].Matches));
        Assert.Equal((4, 10, 100), ((await MapAsync($"&season={before.Number}")).Games, (await MapAsync($"&season={current.Number}")).Games, (await MapAsync("")).Games));
        async Task<TeamMap> MapAsync(string season) =>
            (await GetAsync<FaceitTeam>(client, $"games/cs2/faceit/maps?members={Member}{season}")).Maps.Single(map => map.Name == (season.Length > 0 ? "Nuke" : "Mirage"));
        var stats = await GetAsync<ServerStatsPage>(client, $"games/stats/cs2?season={before.Number}");
        Assert.Equal(before.Number, stats.Page.Season!.Chosen);
        Assert.Equal(4, stats.Page.Matches.Count);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(Base + "games/cs2/faceit?season=12345678901")).StatusCode);
    }

    [Fact]
    public async Task OnePersonCantAskForManyFaceitRooms()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        async Task<string> AskAsync(string link) =>
            (await (await client.PostAsJsonAsync(Base + "games/cs2/faceit/room", new FaceitRoomInput(link), ApiJson.Options)).Content.ReadAsStringAsync());
        Assert.Contains("Faceit.BadLink", await AskAsync("https://example.test"), StringComparison.Ordinal);
        for (int i = 0; i < 9; i++)
            Assert.Contains("Faceit.NoMatch", await AskAsync("1-0a1b2c3d-1111-2222-3333-444455556666"), StringComparison.Ordinal);
        Assert.Contains("Faceit.Busy", await AskAsync("1-0a1b2c3d-1111-2222-3333-444455556666"), StringComparison.Ordinal);
    }

    [Fact]
    public async Task AdministratorsChooseWhereTheMetaIsPosted()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Admin);
        var page = await GetAsync<MetaPostsPage>(client, "games/dota2/meta/posts");
        Assert.Equal((MetaSchedule.Off, null), (page.Posts.Schedule, page.Posts.ChannelId));
        async Task<HttpStatusCode> SaveAsync(MetaPosts posts) => (await client.PutAsJsonAsync(Base + "games/dota2/meta/posts", posts, ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SaveAsync(page.Posts with { Schedule = MetaSchedule.Daily }));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SaveAsync(page.Posts with { ChannelId = 999 }));
        var chosen = page.Posts with { Schedule = MetaSchedule.Weekly, ChannelId = page.Channels[0].Id, Day = DayOfWeek.Friday, Hour = 18, Count = 5 };
        Assert.Equal(HttpStatusCode.NoContent, await SaveAsync(chosen));
        Assert.Equal(chosen, (await GetAsync<MetaPostsPage>(client, "games/dota2/meta/posts")).Posts);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await fixture.SignInAsync(Member)).GetAsync(Base + "games/dota2/meta/posts")).StatusCode);
    }

    [Fact]
    public async Task PhasmophobiaHasEveryGhostWithTheEvidenceItCanShow()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        var guide = await GetAsync<PhasmophobiaGuide>(client, "games/phasmophobia");
        Assert.Equal(7, guide.Evidence.Count);
        Assert.All(guide.Ghosts, ghost => Assert.Equal(8, ghost.Shown.Count));
        // The Mimic shows Ghost Orbs even when the contract gives no evidence.
        Assert.Equal(["orb"], guide.Ghosts.Single(ghost => ghost.Ghost.Id == "mimic").Shown.First(sets => sets is { Count: 0, Forced: true }).Sets.Single());
        Assert.All(guide.Maps, map => Assert.NotEmpty(map.Cursed));
        var maps = await GetAsync<PhasmoMap[]>(client, "games/phasmophobia/maps");
        Assert.Equal(guide.Maps.Select(map => map.Id), maps.Select(map => map.Id));
        Assert.All(maps, map => Assert.NotEmpty(map.Plans));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Base + "games/phasmophobia/data")).StatusCode);
        Assert.All((await GetAsync<PhasmoData>(await fixture.SignInAsync(Admin), "games/phasmophobia/data")).Checks, check => Assert.True(check.NeedsCheck));
    }
}
