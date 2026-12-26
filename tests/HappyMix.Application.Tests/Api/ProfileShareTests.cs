using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Activity;
using HappyMix.Application.Home;
using HappyMix.Bot.Services;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class ProfileShareTests
{
    private const string Share = Base + "me/share";
    private static readonly string[] Tiers = ["iron", "bronze", "silver", "gold", "platinum", "emerald", "diamond", "master", "grandmaster", "challenger"];
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3];

    private static async Task<MyProfileShare> SaveAsync(HttpClient owner, params string[] parts)
    {
        var saved = await owner.PutAsJsonAsync(Share, new ProfileShareInput(parts), ApiJson.Options);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        return (await saved.Content.ReadFromJsonAsync<MyProfileShare>(ApiJson.Options))!;
    }

    private static string Api(MyProfileShare share) => "/api/v1/shared/" + share.Path!.Split('/')[^1];

    [Fact]
    public async Task ALinkShowsAProfileToSomeoneWhoIsNotSignedInUntilItIsTurnedOff()
    {
        await using var fixture = await CreateAsync();
        var (guest, owner) = (await fixture.SignInAsync(null), await fixture.SignInAsync(Organizer));
        await owner.PutAsJsonAsync(Base + "card", new MemberCardInput([], "Support <b>", "mint"), ApiJson.Options);
        await owner.PutAsync(Base + "card/picture", new ByteArrayContent(Png));
        Assert.Null((await owner.GetFromJsonAsync<MyProfileShare>(Share, ApiJson.Options))!.Path);

        var share = await SaveAsync(owner, "places", "roles");
        Assert.Equal(["roles", "places"], share.Parts);
        var page = (await guest.GetFromJsonAsync<SharedProfilePage>(Api(share), ApiJson.Options))!;
        Assert.Equal(("Test server", "User 5", "Support <b>", null), (page.Server, page.Person.Name, page.Card.About, page.MemberPage));
        // They are in the voice channel, which is nothing for guests.
        Assert.Equal((null, null, null, null, 0), (page.Card.Voice, page.Card.Free, page.Card.Mine, page.Card.Rules, page.Card.Groups.Count));
        Assert.Equal(Png, await guest.GetByteArrayAsync(page.Picture));
        // The rest of the site stays closed.
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync(Base + $"members/{Organizer}/card")).StatusCode);

        string html = await guest.GetStringAsync(share.Path);
        Assert.Contains("<meta property=\"og:title\" content=\"User 5\" />", html, StringComparison.Ordinal);
        Assert.Contains("Support &lt;b&gt;", html, StringComparison.Ordinal);
        Assert.Contains($"content=\"http://localhost{Api(share)}/picture?v=", html, StringComparison.Ordinal);
        Assert.Contains("name=\"theme-color\" content=\"#72ddb4\"", html, StringComparison.Ordinal);

        // A member of the server can go on to the whole profile, an outsider can't.
        var member = (await (await fixture.SignInAsync(Member)).GetFromJsonAsync<SharedProfilePage>(Api(share), ApiJson.Options))!;
        Assert.Equal($"/app/servers/{Server}/people/{Organizer}", member.MemberPage);
        Assert.Null((await (await fixture.SignInAsync(Outsider)).GetFromJsonAsync<SharedProfilePage>(Api(share), ApiJson.Options))!.MemberPage);

        // Changing what it shows keeps the link; turning it off ends it at once, and the next one is another.
        Assert.Equal(share.Path, (await SaveAsync(owner)).Path);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Share)).StatusCode);
        foreach (string address in new[] { Api(share), Api(share) + "/picture", share.Path! })
            Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(address)).StatusCode);
        Assert.NotEqual(share.Path, (await SaveAsync(owner)).Path);
    }

    [Fact]
    public async Task OnlyChosenPartsAreShownAndHiddenOnesNever()
    {
        await using var fixture = await CreateAsync();
        var (guest, admin) = (await fixture.SignInAsync(null), await fixture.SignInAsync(Admin));
        var share = await SaveAsync(admin, "roles");
        Assert.True((await guest.GetFromJsonAsync<SharedProfilePage>(Api(share), ApiJson.Options))!.Card.Administrator);
        await SaveAsync(admin, "stats");
        Assert.False((await guest.GetFromJsonAsync<SharedProfilePage>(Api(share), ApiJson.Options))!.Card.Administrator);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PutAsJsonAsync(Share, new ProfileShareInput(["voice"]), ApiJson.Options)).StatusCode);
        foreach (string token in new[] { "x", "../../servers", new string('a', 22), new string('a', 5000) })
            Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync("/api/v1/shared/" + Uri.EscapeDataString(token))).StatusCode);
    }

    [Fact]
    public async Task AProfileIsPostedWhereItsOwnerMayWrite()
    {
        await using var fixture = await CreateAsync();
        var owner = await fixture.SignInAsync(Organizer);
        await owner.PutAsync(Base + "card/picture", new ByteArrayContent(Png));
        async Task<HttpStatusCode> Post(ulong channel) =>
            (await owner.PostAsJsonAsync(Share + "/posts", new ProfilePostInput(channel, ["titles"]), ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Post(51));
        Assert.Empty(fixture.Profiles.Posts);
        Assert.Equal(HttpStatusCode.NoContent, await Post(50));
        var post = Assert.Single(fixture.Profiles.Posts);
        Assert.Equal((50UL, Organizer), (post.ChannelId, post.Profile.Person.Id));
        Assert.Equal(Png, post.Picture!.Data);
        // The post has the link, so there is one now.
        var share = (await owner.GetFromJsonAsync<MyProfileShare>(Share, ApiJson.Options))!;
        Assert.EndsWith(post.Profile.Share.Token, share.Path, StringComparison.Ordinal);
        Assert.Equal(["titles"], share.Parts);
        fixture.Profiles.Answer = ProfilePosted.TooSoon;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Post(50));
    }

    [Theory]
    [InlineData("en", "Legend 5", "Voice of the server", "Leaderboard: Voice **#1**")]
    [InlineData("uk", "Легенда 5", "", "Рейтинг: ")]
    [InlineData("ru", "Легенда 5", "", "Рейтинг: ")]
    public void TheMessageHasTheBestOfAProfile(string language, string rank, string title, string places)
    {
        var card = new MemberCard(7, false, MemberTier.Member, "Support *EU*", "#a1b2c3", null, false, null, null, null, null, null, null, [], [new(LeaderboardKind.Voice, true, 1)],
            null, null, null, [], new HomeDota(5, 5, null, 12, 8), new HomeCs2(7, 1480, 52, null), new HomeLol(null, null, 0, 0, 0, false), null, null);
        var profile = new SharedProfile(new ProfileShare("t", 1, 7, []), new DashboardServerInfo(1, "S", null, 1), new DashboardPerson(7, "A_b", "https://cdn.test/a.png", true, false), card,
            [new(LeaderboardKind.Voice, null, new(1, 100, 0)), new(LeaderboardKind.Games, null, new(11, 100, 0))], []);
        var message = DiscordProfilePublisher.Message(profile, language, new Dictionary<string, string> { ["dota-5"] = "<:rank_dota_5:9>" }, "attachment://background.gif", "https://dash.test/p/t");
        var container = message.Components.OfType<Discord.ContainerComponent>().Single();
        Assert.Equal(0xA1B2C3u, container.AccentColor);
        Assert.Equal("attachment://background.gif", container.Components.OfType<Discord.MediaGalleryComponent>().Single().Items.Single().Media.Url);
        string text = string.Join('\n', container.Components.SelectMany(part => part is Discord.SectionComponent section ? section.Components : [part])
            .OfType<Discord.TextDisplayComponent>().Select(part => part.Content));
        Assert.Contains("## A\\_b\nSupport \\*EU\\*", text, StringComparison.Ordinal);
        Assert.Contains($"<:rank_dota_5:9> **Dota 2** · {rank}", text, StringComparison.Ordinal);
        Assert.Contains("**CS2** · FACEIT 7", text, StringComparison.Ordinal);
        Assert.Contains(title, text, StringComparison.Ordinal);
        Assert.Contains(places, text, StringComparison.Ordinal);
        // No rank, or a place outside the top ten, isn't worth a line.
        Assert.DoesNotContain("League", text, StringComparison.Ordinal);
        Assert.DoesNotContain("#11", text, StringComparison.Ordinal);
        Assert.DoesNotContain("App_", text, StringComparison.Ordinal);
        Assert.DoesNotContain("Title_", text, StringComparison.Ordinal);
    }

    [Fact]
    public void EveryRankHasAPictureForDiscord()
    {
        string[] names = [.. Enumerable.Range(1, 8).Select(medal => $"dota-{medal}"), .. Enumerable.Range(1, 10).Select(level => $"faceit-{level}"),
            .. Tiers.Select(tier => "lol-" + tier)];
        foreach (string name in names)
        {
            using var picture = RankEmojis.Picture(name);
            Assert.NotNull(picture);
        }
    }
}
