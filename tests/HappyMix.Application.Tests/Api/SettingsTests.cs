using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Guilds;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

/// <summary>The Settings page through the API.</summary>
public sealed class SettingsTests
{
    private static Task<HttpResponseMessage> SaveAsync(HttpClient client, params (string Key, string Value)[] changes) =>
        client.PatchAsJsonAsync(Base + "settings", new SettingsChange(changes.ToDictionary(item => item.Key, item => item.Value)), ApiJson.Options);

    private static async Task<Dictionary<string, string>> ReadAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<SettingsPage>(Base + "settings", ApiJson.Options))!.Settings.ToDictionary(item => item.Key, item => item.Value);

    [Fact]
    public async Task OnlyAdministratorsSeeAndChangeSettings()
    {
        await using var fixture = await CreateAsync();
        foreach (ulong user in new[] { Member, Organizer, Outsider })
        {
            var client = await fixture.SignInAsync(user);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Base + "settings")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await SaveAsync(client, ("coins.enabled", "true"))).StatusCode);
        }
        Assert.Equal(HttpStatusCode.OK, (await (await fixture.SignInAsync(Admin)).GetAsync(Base + "settings")).StatusCode);
    }

    [Fact]
    public async Task ANewServerHasTheDefaults()
    {
        await using var fixture = await CreateAsync();
        var page = await (await fixture.SignInAsync(Admin)).GetFromJsonAsync<SettingsPage>(Base + "settings", ApiJson.Options);
        Assert.All(page!.Settings, item => Assert.Equal(item.Default, item.Value));
        Assert.All(page.Settings.Where(item => item.Parent is not null), item => Assert.Contains(page.Settings, parent => parent.Key == item.Parent));
    }

    [Fact]
    public async Task ChangesFromEveryPlaceAreSavedAndTheRestStays()
    {
        await using var fixture = await CreateAsync();
        // Kept although the page doesn't show them: followed teams and the week already posted.
        await fixture.Sender.Send(new UpdateGuildSettingsCommand(Server, "UTC", saved => saved with { Preferences = new([7], WeeklyPostedFor: "2026-12-21") }));
        var admin = await fixture.SignInAsync(Admin);
        var response = await SaveAsync(admin, ("general.channel", "50"), ("general.timeZone", "Europe/Warsaw"), ("general.organizers", "60"), ("coins.voice", "25"),
            ("soundpad.callers", "admins"), ("members.regularsFirst", "true"), ("esports.maps", "false"), ("esports.weekStart", "Sunday"));
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        var now = await ReadAsync(admin);
        Assert.Equal(("50", "Europe/Warsaw", "60", "25"), (now["general.channel"], now["general.timeZone"], now["general.organizers"], now["coins.voice"]));
        Assert.Equal(("admins", "true", "false", "Sunday", "true"),
            (now["soundpad.callers"], now["members.regularsFirst"], now["esports.maps"], now["esports.weekStart"], now["esports.results"]));
        var saved = (await fixture.Sender.Send(new GetGuildSettingsQuery(Server))).Value!.Preferences!;
        Assert.Equal((7L, "2026-12-21"), (Assert.Single(saved.CounterStrikeTeamIds!), saved.WeeklyPostedFor));
    }

    [Fact]
    public async Task AGameHasItsOwnChannelTeamsAndStreams()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        var found = await admin.GetFromJsonAsync<EsportsTeam[]>(Base + "settings/cs2/teams?text=navi", ApiJson.Options);
        Assert.Equal(3216, Assert.Single(found!).Id);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync(Base + "settings/chess/teams?text=navi")).StatusCode);
        Assert.True((await admin.PostAsync(Base + "settings/cs2/channel", null)).IsSuccessStatusCode);

        // Sent out of order: the own lists are switched on before their items change.
        var response = await SaveAsync(admin, ("cs2.streamTags", "Fun, #Cozy,fun"), ("cs2.streamLanguages", "UK,en"), ("cs2.ownStreamLists", "true"), ("cs2.streams", "true"),
            ("cs2.teams", "3216,99,3216"), ("cs2.twitch", "https://www.twitch.tv/ESL_CS, shroud"), ("cs2.language", "ru"), ("cs2.pingRole", "60"),
            ("cs2.streamOrder", "viewers,language"), ("cs2.names", "NAVI=3216\n\nVita = 3455"), ("dota2.teams", ""));
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        var page = (await response.Content.ReadFromJsonAsync<SettingsPage>(ApiJson.Options))!;
        Assert.Equal("Natus Vincere", Assert.Single(page.Teams).Name);
        var now = page.Settings.ToDictionary(item => item.Key, item => item.Value);
        Assert.Equal(("50", "3216,99", "esl_cs,shroud", "", "default"), (now["cs2.channel"], now["cs2.teams"], now["cs2.twitch"], now["dota2.teams"], now["dota2.twitch"]));
        Assert.Equal(("Fun,Cozy", "uk,en", "viewers,language", "NAVI=3216\nVita=3455"),
            (now["cs2.streamTags"], now["cs2.streamLanguages"], now["cs2.streamOrder"], now["cs2.names"]));
        var saved = (await fixture.Sender.Send(new GetGuildSettingsQuery(Server))).Value!.Preferences!;
        Assert.Equal((60UL, "ru", null), (saved.CounterStrikePingRoleId, saved.CounterStrikeLanguage, saved.Dota2Discovery));
        Assert.Equal(new StreamDiscoveryPreferences(true, "uk,en", "Ukraine,UA,Україна", "Fun,Cozy", "viewers,language"), saved.CounterStrikeDiscovery);

        // The own lists come back after following the community's for a while.
        await SaveAsync(admin, ("cs2.ownStreamLists", "false"));
        saved = (await fixture.Sender.Send(new GetGuildSettingsQuery(Server))).Value!.Preferences!;
        Assert.Equal("uk", saved.DiscoveryFor(Domain.Esports.Esport.CounterStrike2, CommunityDefaults.Ukrainian).Languages);
        await SaveAsync(admin, ("cs2.ownStreamLists", "true"), ("cs2.teams", "default"));
        now = await ReadAsync(admin);
        Assert.Equal(("uk,en", "default"), (now["cs2.streamLanguages"], now["cs2.teams"]));
    }

    [Fact]
    public async Task PeopleAreKeptFromTheSoundpadAndLetBack()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        async Task<SettingsPage> PageAsync() => (await admin.GetFromJsonAsync<SettingsPage>(Base + "settings", ApiJson.Options))!;
        Task<HttpResponseMessage> BanAsync(ulong user) => admin.PutAsJsonAsync(Base + $"settings/soundpad/bans/{user}", new SoundpadBanInput("Too loud"), ApiJson.Options);

        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await BanAsync(999)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await BanAsync(Member)).StatusCode);
        var ban = Assert.Single((await PageAsync()).SoundpadBans);
        Assert.Equal((Member, Admin, "Too loud"), (ban.UserId, ban.By, ban.Reason));
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync(Base + $"settings/soundpad/bans/{Member}")).StatusCode);
        Assert.Empty((await PageAsync()).SoundpadBans);
    }

    [Fact]
    public async Task RolesEnterAndLeaveTheShop()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        async Task<HttpStatusCode> PriceAsync(HttpClient client, ulong role, int price) =>
            (await client.PutAsJsonAsync(Base + $"settings/shop/{role}", new ShopPrice(price), ApiJson.Options)).StatusCode;
        async Task<(ulong, int)[]> ShopAsync() =>
            (await admin.GetFromJsonAsync<SettingsPage>(Base + "settings", ApiJson.Options))!.Shop.Select(item => (item.RoleId, item.PricePerHour)).ToArray();

        Assert.Equal(HttpStatusCode.Forbidden, await PriceAsync(await fixture.SignInAsync(Member), 60, 20));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PriceAsync(admin, 61, 20));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PriceAsync(admin, 999, 20));
        Assert.Equal(HttpStatusCode.BadRequest, await PriceAsync(admin, 60, -1));
        Assert.Empty(await ShopAsync());
        Assert.Equal(HttpStatusCode.NoContent, await PriceAsync(admin, 60, 20));
        Assert.Equal([(60UL, 20)], await ShopAsync());
        Assert.Equal(HttpStatusCode.NoContent, await PriceAsync(admin, 60, 0));
        Assert.Empty(await ShopAsync());
    }

    [Fact]
    public async Task ServerNumbersAreSavedTogetherAndApartFromOtherServers()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        Assert.Equal(HttpStatusCode.OK, (await SaveAsync(admin, ("leaderboard.weekMatches", "7"), ("leaderboard.allTimeMatches", "20"), ("leaderboard.topGames", "12"),
            ("leaderboard.titleHour", "20"), ("members.birthdayHour", "11"), ("members.linkedAccounts", "2"), ("events.inviteDays", "4"), ("events.people", "60"),
            ("clips.repostMinutes", "0"), ("clips.misses", "3"))).StatusCode);
        var store = (IServerRulesStore)fixture.Services.GetService(typeof(IServerRulesStore))!;
        Assert.Equal(new ServerRules(Server, 7, 20, 12, 20, 11, 4, 60, 2, 0, 3), await store.GetAsync(Server));
        Assert.Equal(new ServerRules(OtherServer), await store.GetAsync(OtherServer));
    }

    [Theory]
    [InlineData("leaderboard.titleHour", "24")]
    [InlineData("events.people", "101")]
    [InlineData("cs2.teams", "navi")]
    [InlineData("cs2.teams", "1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21")]
    [InlineData("cs2.twitch", "https://example.com/shroud")]
    [InlineData("cs2.language", "de")]
    [InlineData("cs2.pingRole", "62")]
    [InlineData("cs2.streamOrder", "luck")]
    [InlineData("cs2.streamLanguages", "ukrainian!")]
    [InlineData("cs2.names", "NAVI 3216")]
    [InlineData("coins.voice", "-1")]
    [InlineData("esports.lead", "0")]
    [InlineData("esports.weekStart", "Someday")]
    [InlineData("general.channel", "51")]
    [InlineData("general.organizers", "60,62")]
    [InlineData("general.timeZone", "Mars/Base")]
    [InlineData("coins.enabled", "yes")]
    [InlineData("nothing", "1")]
    public async Task OneWrongValueSavesNothing(string key, string value)
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        var response = await SaveAsync(admin, ("members.regularsOnly", "true"), (key, value));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Contains("setting:" + key, await response.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        Assert.Equal("false", (await ReadAsync(admin))["members.regularsOnly"]);
    }
}
