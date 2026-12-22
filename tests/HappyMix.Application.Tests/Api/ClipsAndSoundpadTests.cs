using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Home;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class ClipsAndSoundpadTests
{
    private static async Task<T> GetAsync<T>(HttpClient client, string path) => (await client.GetFromJsonAsync<T>(Base + path, ApiJson.Options))!;

    private static Task<bool> AddAsync(ApiFixture fixture, string id, ulong author, ulong channel, DateTimeOffset at, string game = "dota-2") =>
        fixture.Services.GetRequiredService<IClipStore>().AddAsync(new OutplayedClip(Server, id, game, game, $"https://outplayed.tv/{game}/{id}", channel, channel, 700, author, at,
            null, null, 30));

    [Fact]
    public async Task ClipsComeOnlyFromChannelsTheMemberCanOpen()
    {
        await using var fixture = await CreateAsync();
        var now = DateTimeOffset.UtcNow;
        await AddAsync(fixture, "open", Member, 50, now);
        await AddAsync(fixture, "secret", Member, 51, now);
        var member = await fixture.SignInAsync(Organizer);

        var page = await GetAsync<ClipPage>(member, "clips?view=all");
        Assert.Equal(("open", 1), (Assert.Single(page.Clips).Id, page.Total));
        Assert.Equal(2, (await GetAsync<ClipPage>(await fixture.SignInAsync(Admin), "clips?view=all")).Total);
        Assert.Equal(HttpStatusCode.NotFound, (await member.GetAsync(Base + "clips/secret")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await member.PutAsJsonAsync(Base + "clips/secret/favorite", new ClipFavoriteInput(false, true), ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await member.PostAsJsonAsync(Base + "clips/secret/posts", new ClipPostInput(50), ApiJson.Options)).StatusCode);
    }

    [Fact]
    public async Task OwnFavoritesAndTheServersAreApart()
    {
        await using var fixture = await CreateAsync();
        await AddAsync(fixture, "one", Member, 50, DateTimeOffset.UtcNow);
        var client = await fixture.SignInAsync(Organizer);
        (await client.PutAsJsonAsync(Base + "clips/one/favorite", new ClipFavoriteInput(false, true), ApiJson.Options)).EnsureSuccessStatusCode();
        var clip = await GetAsync<ClipItem>(client, "clips/one");
        Assert.Equal((false, true), (clip.Favorite, clip.Mine));
        Assert.Single((await GetAsync<ClipPage>(client, "clips?view=myFavorites")).Clips);
        Assert.Empty((await GetAsync<ClipPage>(client, "clips?view=favorites")).Clips);
        Assert.Empty((await GetAsync<ClipPage>(client, "clips?view=mine")).Clips);
    }

    [Fact]
    public async Task DaysAreTheServersAndAPageAfterTheLastIsEmpty()
    {
        await using var fixture = await CreateAsync();
        await AddAsync(fixture, "old", Member, 50, new DateTimeOffset(2026, 12, 1, 12, 0, 0, TimeSpan.Zero));
        await AddAsync(fixture, "new", Member, 50, new DateTimeOffset(2026, 12, 3, 12, 0, 0, TimeSpan.Zero), "cs2");
        var client = await fixture.SignInAsync(Member);
        Assert.Equal("old", Assert.Single((await GetAsync<ClipPage>(client, "clips?view=all&to=2026-12-01")).Clips).Id);
        Assert.Equal("new", Assert.Single((await GetAsync<ClipPage>(client, "clips?view=all&from=2026-12-02")).Clips).Id);
        Assert.Equal("new", Assert.Single((await GetAsync<ClipPage>(client, "clips?view=all&game=cs2")).Clips).Id);
        Assert.Equal("old", (await GetAsync<ClipPage>(client, "clips?view=all&oldest=true")).Clips[0].Id);
        Assert.Empty((await GetAsync<ClipPage>(client, "clips?view=all&page=2")).Clips);
    }

    [Fact]
    public async Task AClipIsPostedWhereAllowedAndAnAdministratorDeletesIt()
    {
        await using var fixture = await CreateAsync();
        await AddAsync(fixture, "one", Member, 50, DateTimeOffset.UtcNow);
        var client = await fixture.SignInAsync(Member);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync(Base + "clips/one/posts", new ClipPostInput(50), ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PostAsJsonAsync(Base + "clips/one/posts", new ClipPostInput(51), ApiJson.Options)).StatusCode);
        var admin = await fixture.SignInAsync(Admin);
        var removed = await (await admin.DeleteAsync(Base + "clips/one")).Content.ReadFromJsonAsync<ClipRemoved>(ApiJson.Options);
        Assert.False(removed!.MessageDeleted);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.DeleteAsync(Base + "clips/one")).StatusCode);
    }

    [Fact]
    public async Task TheSoundpadHasItsSoundsUnlessItIsOffOrTheMemberIsBanned()
    {
        await using var fixture = await CreateAsync();
        var store = fixture.Services.GetRequiredService<ISoundpadStore>();
        await store.AddSoundAsync(new Sound(Guid.NewGuid(), Server, "Horn", 5, 100, true, 1500, Admin, DateTimeOffset.UtcNow, 0), [1]);
        var client = await fixture.SignInAsync(Member);
        var off = await GetAsync<SoundpadPage>(client, "soundpad");
        Assert.False(off.Enabled);
        Assert.Empty(off.Sounds);

        await store.SaveSettingsAsync(new SoundpadSettings(Server, Enabled: true, AdminsPlayFree: true));
        var page = await GetAsync<SoundpadPage>(client, "soundpad");
        Assert.Equal(("Horn", 5, 1500), (Assert.Single(page.Sounds).Name, page.Sounds[0].Price, page.Sounds[0].DurationMs));
        Assert.Equal((null, 10), (page.Coins, page.Rules.IdleMinutes));
        Assert.Equal(0, (await GetAsync<SoundpadPage>(await fixture.SignInAsync(Admin), "soundpad")).Sounds[0].Price);

        await store.BanAsync(Server, new SoundpadBan(Member, Admin, DateTimeOffset.UtcNow, "Too loud"));
        var banned = await GetAsync<SoundpadPage>(client, "soundpad");
        Assert.Equal((true, "Too loud", 0), (banned.Banned, banned.BanReason, banned.Sounds.Count));
    }
}
