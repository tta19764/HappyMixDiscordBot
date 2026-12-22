using System.Net;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Home;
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
    public async Task UnknownPartsColorsAndPeopleAreRefused()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Member);
        async Task<HttpStatusCode> Save(MemberCardInput card) => (await client.PutAsJsonAsync(Base + "card", card, ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Save(new(["coins"], null, null)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Save(new([], null, "red")));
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
