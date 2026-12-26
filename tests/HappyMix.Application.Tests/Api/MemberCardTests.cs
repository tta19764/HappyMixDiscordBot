using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Home;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class MemberCardTests
{
    private static async Task<MemberCard> CardAsync(HttpClient client, ulong member) =>
        (await client.GetFromJsonAsync<MemberCard>(Base + $"members/{member}/card", ApiJson.Options))!;

    [Fact]
    public async Task EveryoneDecidesWhatTheirCardShows()
    {
        await using var fixture = await CreateAsync();
        var (viewer, owner) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer));
        var card = await CardAsync(viewer, Organizer);
        Assert.Equal(("Lobby", null, null), (card.Voice?.Room, card.About, card.Mine));

        var saved = await owner.PutAsJsonAsync(Base + "card", new MemberCardInput(["voice", "voice"], "  Support,\n EU  evenings ", "mint"), ApiJson.Options);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        card = await CardAsync(viewer, Organizer);
        Assert.Equal((null, "Support, EU evenings", "mint"), (card.Voice, card.About, card.Color));
        // One's own card keeps the hidden part, with the choice next to it.
        card = await CardAsync(owner, Organizer);
        Assert.Equal("Lobby", card.Voice?.Room);
        Assert.Equal(["voice"], card.Mine!.Hidden);
    }

    [Fact]
    public async Task ACardCanHaveAPictureOfItsOwn()
    {
        await using var fixture = await CreateAsync();
        var (viewer, owner) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer));
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3];
        async Task<HttpStatusCode> Upload(byte[] data) => (await owner.PutAsync(Base + "card/picture", new ByteArrayContent(data))).StatusCode;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Upload("<svg/>"u8.ToArray()));
        Assert.Equal(HttpStatusCode.NoContent, await Upload(png));
        Assert.NotNull((await CardAsync(viewer, Organizer)).PictureAt);
        Assert.Null((await CardAsync(viewer, Member)).PictureAt);
        Assert.Equal(png, await viewer.GetByteArrayAsync(Base + $"members/{Organizer}/card/picture"));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync(Base + "card/picture")).StatusCode);
        Assert.Null((await CardAsync(viewer, Organizer)).PictureAt);
    }

    [Fact]
    public async Task ABackgroundOfTheServerCanBeChosen()
    {
        await using var fixture = await CreateAsync();
        var (viewer, owner) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer));
        async Task<HttpStatusCode> Choose(string scene) =>
            (await owner.PutAsJsonAsync(Base + "card", new MemberCardInput([], null, null, Scene: scene), ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Choose("nothing"));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Choose(Guid.NewGuid().ToString()));

        var own = new ServerBackground(Guid.NewGuid(), "Our base");
        byte[] gif = [.. "GIF89a"u8, 1, 2, 3];
        await fixture.Services.GetRequiredService<IServerBackgroundStore>().AddAsync(Server, own, new GroupImage("image/gif", gif, DateTimeOffset.UnixEpoch));
        Assert.Equal(gif, await viewer.GetByteArrayAsync(Base + $"backgrounds/{own.Id}/picture"));
        Assert.Equal([own], (await viewer.GetFromJsonAsync<BackgroundsPage>(Base + "backgrounds", ApiJson.Options))!.Own);
        Assert.Equal(HttpStatusCode.OK, await Choose(own.Id.ToString()));
        Assert.Equal(own.Id.ToString(), (await CardAsync(viewer, Organizer)).Scene);

        // Gone from profiles together with the background.
        await fixture.Services.GetRequiredService<IServerBackgroundStore>().RemoveAsync(Server, own.Id);
        Assert.Null((await CardAsync(viewer, Organizer)).Scene);
        // Their own choices lose it too: the site shows them as they are, and saving refuses a background that is gone.
        var mine = (await CardAsync(owner, Organizer)).Mine!;
        Assert.Null(mine.Scene);
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(Base + "card", new MemberCardInput([], "Hello", null, Scene: mine.Scene), ApiJson.Options)).StatusCode);
    }

    [Fact]
    public async Task AMovingPictureIsKeptAsItIsWithinTheServersLimit()
    {
        await using var fixture = await CreateAsync();
        var looks = fixture.Services.GetRequiredService<ILookStore>();
        var (viewer, owner) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer));
        async Task<HttpResponseMessage> Upload(byte[] data) => await owner.PutAsync(Base + "card/picture", new ByteArrayContent(data));
        byte[] Sized(ReadOnlySpan<byte> start, int length)
        {
            byte[] data = new byte[length];
            start.CopyTo(data);
            return data;
        }

        byte[] gif = Sized("GIF89a"u8, 3 * 1024 * 1024);
        Assert.Equal(HttpStatusCode.NoContent, (await Upload(gif)).StatusCode);
        var shown = await viewer.GetAsync(Base + $"members/{Organizer}/card/picture");
        Assert.Equal(("image/gif", gif.Length), (shown.Content.Headers.ContentType?.MediaType, (await shown.Content.ReadAsByteArrayAsync()).Length));
        // A still one has to be smaller.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Upload(Sized([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], gif.Length))).StatusCode);

        await looks.SaveSettingsAsync(new LookSettings(Server, PictureMegabytes: 2));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Upload(gif)).StatusCode);
        Assert.Equal(new MemberCardRules(true, 2, null), (await CardAsync(owner, Organizer)).Rules);
        await looks.SaveSettingsAsync(new LookSettings(Server, MovingPictures: false));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Upload(Sized("GIF89a"u8, 100))).StatusCode);
        byte[] webp = Sized("RIFF\0\0\0\0WEBPVP8X\0\0\0\0"u8, 40);
        Assert.Equal(HttpStatusCode.NoContent, (await Upload(webp)).StatusCode);
        webp[20] = 2;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Upload(webp)).StatusCode);
    }

    [Fact]
    public async Task OnePictureFillsTheMiniProfileAndTheProfileInItsOwnWay()
    {
        await using var fixture = await CreateAsync();
        var (viewer, owner, admin) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Admin));
        async Task<HttpStatusCode> Save(MemberCardLayout? layout, MemberCardLayout? wide = null) =>
            (await owner.PutAsJsonAsync(Base + "card", new MemberCardInput([], null, null, Full: true, Layout: layout, Wide: wide), ApiJson.Options)).StatusCode;
        var spot = new MemberCardSpot(0.5, 0.4, 1);
        var layout = new MemberCardLayout(CardRest.Part, spot, new MemberCardSpot(0.52, 0.38, 1.1), 54, 75);
        var wide = layout with { Rest = CardRest.Blur, Height = 30 };

        Assert.Equal(HttpStatusCode.OK, await Save(layout, wide));
        var card = await CardAsync(viewer, Organizer);
        Assert.Equal((layout, wide), (card.Layout, card.Wide));
        var members = (await viewer.GetFromJsonAsync<ServerMembers>(Base + "members", ApiJson.Options))!.Members;
        Assert.Equal(layout, members.Single(member => member.UserId == Organizer).Layout);

        foreach (var wrong in new[]
        {
            layout with { Height = 10 }, layout with { Dark = 0 }, layout with { Top = spot with { X = 1.1 } },
            layout with { Under = spot with { Zoom = 5 } }, layout with { Top = null! }
        })
        {
            Assert.NotEqual(HttpStatusCode.OK, await Save(wrong));
            Assert.NotEqual(HttpStatusCode.OK, await Save(layout, wrong));
        }

        // Taking the picture away leaves no choices for the next one.
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync(Base + $"members/{Organizer}/card/picture")).StatusCode);
        card = await CardAsync(viewer, Organizer);
        Assert.Equal((null, null, false), (card.Layout, card.Wide, card.Full));
    }

    [Fact]
    public async Task TheDiscordBannerShowsOnlyWhenChosenAndAnAdministratorCanTakeItAway()
    {
        await using var fixture = await CreateAsync();
        fixture.Discord.Banners[Organizer] = "https://cdn.discordapp.com/banners/1/a_2.gif";
        var (viewer, owner, admin) = (await fixture.SignInAsync(Member), await fixture.SignInAsync(Organizer), await fixture.SignInAsync(Admin));
        Assert.Null((await CardAsync(viewer, Organizer)).Banner);
        Assert.Equal(fixture.Discord.Banners[Organizer], (await CardAsync(owner, Organizer)).Rules!.DiscordBanner);

        var place = new MemberCardPlace(0.25, 1, 2);
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(Base + "card", new MemberCardInput([], "Hi", "mint", "#a1b2c3", true, true, place), ApiJson.Options)).StatusCode);
        var card = await CardAsync(viewer, Organizer);
        Assert.Equal((fixture.Discord.Banners[Organizer], "#a1b2c3", true, place, null), (card.Banner, card.Color2, card.Full, card.Place, card.Rules));
        // The list of members has the same background, and nothing for who chose none.
        var members = (await viewer.GetFromJsonAsync<ServerMembers>(Base + "members", ApiJson.Options))!.Members;
        var listed = members.Single(member => member.UserId == Organizer);
        Assert.Equal((card.Banner, "mint", "#a1b2c3", true, place), (listed.Banner, listed.Color, listed.Color2, listed.Full, listed.Place));
        Assert.Equal((null, null, null, null), members.Where(member => member.UserId == Member).Select(member => (member.Banner, member.Color, member.PictureAt, member.Scene)).Single());

        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.DeleteAsync(Base + $"members/{Organizer}/card/picture")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync(Base + $"members/{Organizer}/card/picture")).StatusCode);
        card = await CardAsync(viewer, Organizer);
        Assert.Equal((null, false, "Hi", "mint", "#a1b2c3"), (card.Banner, card.Full, card.About, card.Color, card.Color2));
    }

    [Fact]
    public async Task UnknownPartsColorsAndPeopleAreRefused()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        async Task<HttpStatusCode> Save(MemberCardInput card) => (await client.PutAsJsonAsync(Base + "card", card, ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Save(new(["coins"], null, null)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Save(new([], null, "red")));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Save(new([], null, null, "#12345")));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Save(new([], null, null, Place: new(0, 2, 1))));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Save(new([], new string('a', MemberCards.MaxAbout + 1), null)));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Base + $"members/{Outsider}/card")).StatusCode);
    }

    [Fact]
    public void FreeHoursThatTouchCountAsOne()
    {
        (double, double)[] spans = [(20, 22), (18, 20), (23, 24)];
        Assert.Equal(new MemberCardFree(CardFree.Now, 22, false), MemberCardHandlers.Free(spans, 19));
        Assert.Equal(new MemberCardFree(CardFree.Later, 18, false), MemberCardHandlers.Free(spans, 12));
        Assert.Equal(new MemberCardFree(CardFree.Now, null, false), MemberCardHandlers.Free(spans, 23.5));
        Assert.Equal(new MemberCardFree(CardFree.Later, 23, false), MemberCardHandlers.Free(spans, 22));
        Assert.Null(MemberCardHandlers.Free([(8, 9)], 12));
    }
}
