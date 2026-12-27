using System.Net;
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
    public async Task AVideoGetsMoreLineupsFromAnybody()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        var other = await fixture.SignInAsync(Organizer);
        async Task<HttpStatusCode> AddAsync(LineupInput input) => (await other.PostAsJsonAsync(Path, input, ApiJson.Options)).StatusCode;
        async Task<HttpStatusCode> RemoveAsync(HttpClient client, Lineup lineup) => (await client.DeleteAsync($"{Path}/{lineup.Id}")).StatusCode;
        await member.PostAsJsonAsync(Path, Smoke(), ApiJson.Options);
        var first = (await GetAsync<LineupsPage>(member)).Lineups.Single();
        LineupInput Flash(Guid with) => new() { With = with, Map = "mirage", Side = UtilitySide.T, Kind = UtilityKind.Flash, Landing = "Window" };
        Assert.Equal(HttpStatusCode.NoContent, await AddAsync(Flash(first.Id)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await AddAsync(Flash(first.Id)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await AddAsync(Flash(Guid.NewGuid())));
        // The same link does it too.
        Assert.Equal(HttpStatusCode.NoContent, await AddAsync(Smoke(landing: "Jungle")));

        var lineups = (await GetAsync<LineupsPage>(other)).Lineups;
        Assert.Equal(3, lineups.Count);
        Assert.Single(lineups.DistinctBy(lineup => lineup.VideoId));
        Assert.Equal([(false, false), (true, true), (true, true)], lineups.Select(lineup => (lineup.CanEdit, lineup.CanRemove)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await RemoveAsync(other, lineups[0]));
        Assert.Equal(HttpStatusCode.NoContent, await RemoveAsync(other, lineups[1]));
        Assert.Equal(HttpStatusCode.NoContent, await RemoveAsync(member, lineups[0]));
        // The last one takes the video with it, so it is up to who added the video.
        var last = (await GetAsync<LineupsPage>(other)).Lineups.Single();
        Assert.Equal(("Jungle", true, false), (last.Landing, last.CanEdit, last.CanRemove));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await RemoveAsync(other, last));
        Assert.Equal(HttpStatusCode.NoContent, await RemoveAsync(member, last));
        Assert.Empty((await GetAsync<LineupsPage>(member)).Lineups);
    }

    [Fact]
    public async Task ALineupKeepsItsPlaceInTheVideoUntilItIsTakenAway()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        await member.PostAsJsonAsync(Path, Smoke(), ApiJson.Options);
        var lineup = (await GetAsync<LineupsPage>(member)).Lineups.Single();
        Assert.Null(lineup.StartsAt);
        async Task<(HttpStatusCode, int?)> SaveAsync(object input) =>
            ((await member.PutAsJsonAsync($"{Path}/{lineup.Id}", input, ApiJson.Options)).StatusCode, (await GetAsync<LineupsPage>(member)).Lineups.Single().StartsAt);
        Assert.Equal((HttpStatusCode.NoContent, 41), await SaveAsync(new { map = "mirage", side = "t", kind = "smoke", landing = "Window", startsAt = 41 }));
        // The app of an earlier version doesn't know about it.
        Assert.Equal((HttpStatusCode.NoContent, 41), await SaveAsync(new { map = "mirage", side = "t", kind = "flash", landing = "Window" }));
        Assert.Equal((HttpStatusCode.BadRequest, 41), await SaveAsync(new { map = "mirage", side = "t", kind = "flash", landing = "Window", startsAt = -1 }));
        Assert.Equal((HttpStatusCode.NoContent, null), await SaveAsync(new { map = "mirage", side = "t", kind = "flash", landing = "Window", startsAt = (int?)null }));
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
        var map = await MirageAsync(member);
        Assert.DoesNotContain(map.Positions, position => position.Name == "Jungle");
        Assert.Equal(["Jungle", "Window"], map.Hidden.Select(position => position.Name).Order());
        // Saving a hidden one by its name brings the ready one back.
        Assert.Equal(HttpStatusCode.NoContent, await SaveAsync(new PositionInput { Name = "Jungle" }));
        map = await MirageAsync(member);
        Assert.NotEmpty(map.Positions.Single(position => position.Name == "Jungle").Shape);
        Assert.Equal("Window", map.Hidden.Single().Name);
    }

    [Fact]
    public async Task MapsPlayedNowComeFirstWithTheirSpotsDrawn()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        await member.PostAsJsonAsync(Path, Smoke(landing: "Kitchen"), ApiJson.Options);
        var page = await GetAsync<LineupsPage>(member);
        Assert.All(page.Maps.Take(7), map => Assert.True(map is { InPool: true, ImageUrl: not null }, map.Id));
        Assert.All(page.Maps.Skip(7), map => Assert.True(map is { InPool: false, ImageUrl: not null }, map.Id));
        var mirage = page.Maps.Single(map => map.Id == "mirage");
        Assert.All(mirage.Positions, position => Assert.True(position.Shape.Count > 2 && position.Zone is not null, position.Name));
        // "Kitchen" was the name in earlier versions.
        Assert.Equal("Market", page.Lineups.Single().Landing);
        Assert.DoesNotContain(mirage.Positions, position => position.Name == "Kitchen");
        Assert.Equal("image/webp", (await member.GetAsync(mirage.ImageUrl!)).Content.Headers.ContentType!.MediaType);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await fixture.SignInAsync(Outsider)).GetAsync(mirage.ImageUrl!)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await member.GetAsync(Path + "/maps/cobblestone/image")).StatusCode);
    }

    [Fact]
    public async Task AdministratorsSetTheChannels()
    {
        await using var fixture = await CreateAsync();
        var admin = await fixture.SignInAsync(Admin);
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
