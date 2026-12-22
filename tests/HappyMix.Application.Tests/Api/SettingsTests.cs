using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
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

    [Theory]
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
