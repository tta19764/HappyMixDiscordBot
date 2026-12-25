using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Utility;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

public sealed class LineupsTests
{
    private const string Path = Base + "games/cs2/lineups";
    private static readonly ShapePoint[] Corner = [new(0.1, 0.1), new(0.3, 0.1), new(0.3, 0.3)];

    private static async Task<T> GetAsync<T>(HttpClient client, string path = "") => (await client.GetFromJsonAsync<T>(Path + path, ApiJson.Options))!;
    private static async Task<LineupMap> MirageAsync(HttpClient client) => (await GetAsync<LineupsPage>(client)).Maps.Single(map => map.Id == "mirage");
    private static LineupInput Smoke(int video = 1234567, string landing = "Window") =>
        new() { Url = $"https://www.tiktok.com/@someone/video/{video}", Map = "mirage", Side = UtilitySide.T, Kind = UtilityKind.Smoke, Landing = landing };

    [Fact]
    public async Task MembersAddLineupsAndChangeTheirOwn()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        async Task<HttpStatusCode> AddAsync(LineupInput input) => (await member.PostAsJsonAsync(Path, input, ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.NoContent, await AddAsync(Smoke()));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await AddAsync(Smoke()));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await AddAsync(Smoke(404404)));
        Assert.Equal(HttpStatusCode.BadRequest, await AddAsync(new LineupInput { Url = "https://www.tiktok.com/@a/video/7654321", Map = "mirage" }));

        var lineup = (await GetAsync<LineupsPage>(member)).Lineups.Single();
        Assert.Equal(("mirage", UtilitySide.T, "Window", true, true), (lineup.Map, lineup.Side, lineup.Landing, lineup.CanEdit, lineup.CanRemove));
        Assert.Contains("1234567", lineup.EmbedUrl, StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.NoContent, (await member.PutAsJsonAsync($"{Path}/{lineup.Id}", Smoke(landing: "Jungle"), ApiJson.Options)).StatusCode);

        var other = await fixture.SignInAsync(Organizer);
        lineup = (await GetAsync<LineupsPage>(other)).Lineups.Single();
        Assert.Equal(("Jungle", false, false), (lineup.Landing, lineup.CanEdit, lineup.CanRemove));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.PutAsJsonAsync($"{Path}/{lineup.Id}", Smoke(), ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await other.DeleteAsync($"{Path}/{lineup.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await (await fixture.SignInAsync(Admin)).DeleteAsync($"{Path}/{lineup.Id}")).StatusCode);
        Assert.Empty((await GetAsync<LineupsPage>(member)).Lineups);
    }

    [Fact]
    public async Task SpotsGetNamesAndShapesAndLineupsFollowANewName()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        await member.PostAsJsonAsync(Path, Smoke(), ApiJson.Options);
        async Task<HttpStatusCode> SaveAsync(PositionInput input) => (await member.PutAsJsonAsync(Path + "/maps/mirage/positions", input, ApiJson.Options)).StatusCode;
        Assert.Equal(HttpStatusCode.NoContent, await SaveAsync(new PositionInput { Original = "Window", Name = "Sniper window", NameUk = "Вікно", Shape = Corner }));
        var spot = (await MirageAsync(member)).Positions.Single(position => position.Name == "Sniper window");
        Assert.Equal(("Вікно", Corner.Length), (spot.NameUk, spot.Shape.Count));
        Assert.Equal("Sniper window", (await GetAsync<LineupsPage>(member)).Lineups.Single().Landing);
        // A name twice, a shape without an inside and a spot nobody has are refused.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SaveAsync(new PositionInput { Name = "jungle" }));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SaveAsync(new PositionInput { Name = "New spot", Shape = Corner[..2] }));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SaveAsync(new PositionInput { Original = "Nowhere", Name = "Somewhere" }));

        Assert.Equal(HttpStatusCode.Forbidden, (await member.DeleteAsync(Path + "/maps/mirage/positions?name=Jungle")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await (await fixture.SignInAsync(Admin)).DeleteAsync(Path + "/maps/mirage/positions?name=Jungle")).StatusCode);
        Assert.DoesNotContain((await MirageAsync(member)).Positions, position => position.Name == "Jungle");
    }

    [Fact]
    public async Task MapsPlayedNowComeFirstWithTheirSpotsDrawn()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        await member.PostAsJsonAsync(Path, Smoke(landing: "Kitchen"), ApiJson.Options);
        var page = await GetAsync<LineupsPage>(member);
        Assert.All(page.Maps.Take(7), map => Assert.True(map is { InPool: true, GamePicture: true, OwnPicture: false, ImageUrl: not null }, map.Id));
        Assert.All(page.Maps.Skip(7), map => Assert.True(map is { InPool: false, ImageUrl: null }, map.Id));
        var mirage = page.Maps.Single(map => map.Id == "mirage");
        Assert.All(mirage.Positions, position => Assert.True(position.Shape.Count > 2 && position.Zone is not null, position.Name));
        // "Kitchen" was the name in earlier versions.
        Assert.Equal("Market", page.Lineups.Single().Landing);
        Assert.DoesNotContain(mirage.Positions, position => position.Name == "Kitchen");
        Assert.Equal(HttpStatusCode.NotFound, (await member.GetAsync(Path + "/maps/train/image")).StatusCode);
    }

    [Fact]
    public async Task AdministratorsSetThePictureAndTheChannels()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
        async Task<HttpStatusCode> PictureAsync(byte[] data)
        {
            using var body = new ByteArrayContent(data) { Headers = { ContentType = new MediaTypeHeaderValue("image/png") } };
            return (await admin.PutAsync(Path + "/maps/mirage/image", body)).StatusCode;
        }
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await PictureAsync([1, 2, 3]));
        Assert.Equal(HttpStatusCode.NoContent, await PictureAsync([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1]));
        var mirage = await MirageAsync(admin);
        Assert.True(mirage is { OwnPicture: true, GamePicture: true });
        // The game's shapes belong to its own picture.
        Assert.All(mirage.Positions, position => Assert.Empty(position.Shape));
        string address = mirage.ImageUrl!;
        Assert.Equal("image/png", (await admin.GetAsync(address)).Content.Headers.ContentType!.MediaType);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await fixture.SignInAsync(Outsider)).GetAsync(address)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync(Path + "/maps/mirage/image")).StatusCode);
        mirage = await MirageAsync(admin);
        Assert.False(mirage.OwnPicture);
        Assert.Equal("image/webp", (await admin.GetAsync(mirage.ImageUrl!)).Content.Headers.ContentType!.MediaType);

        var page = await GetAsync<LineupChannelsPage>(admin, "/channels");
        async Task<HttpStatusCode> SaveAsync(params MapChannel[] maps) =>
            (await admin.PutAsJsonAsync(Path + "/channels", new LineupChannelsInput { Maps = maps }, ApiJson.Options)).StatusCode;
        ulong channel = page.Channels[0].Id;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PostAsync(Path + "/scan", null)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SaveAsync(new MapChannel("mirage", 999)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await SaveAsync(new MapChannel("mirage", channel), new MapChannel("nuke", channel)));
        Assert.Equal(HttpStatusCode.NoContent, await SaveAsync(new MapChannel("mirage", channel), new MapChannel("nuke", null)));
        Assert.Equal(channel, (await GetAsync<LineupChannelsPage>(admin, "/channels")).Maps.Single(map => map.Map == "mirage").ChannelId);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync(Path + "/scan", null)).StatusCode);
    }
}
