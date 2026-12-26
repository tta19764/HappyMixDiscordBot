using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

using System.Xml.Linq;
using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Barotrauma;
using HappyMix.Application.Tests.Api;
using HappyMix.Bot.Interactions;
using HappyMix.Infrastructure.Steam;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Barotrauma;

public sealed class ModTests
{
    private const string First = "2559634234", Second = "2948012577", Third = "1111111111", Collection = "3453993037";
    private static readonly string Address = $"/api/v1/servers/{Server}/barotrauma/mods";

    [Fact]
    public void IdsAreFoundInLinksAndInTheGamesFiles()
    {
        Assert.Equal([First, Second], ModRules.Ids($"https://steamcommunity.com/sharedfiles/filedetails/?id={First}\nhttps://steamcommunity.com/workshop/filedetails/?l=uk&id={Second}#x {First}"));
        Assert.Equal([First, Second], ModRules.Ids($"{First}, {Second}"));
        // A list the game saved, and its settings.
        Assert.Equal([First, Second], ModRules.Ids($"<mods name=\"20270101\"><Vanilla /><Workshop name=\"Lua 12345678\" id=\"{First}\" /><Local name=\"Mine\" /><Workshop name=\"Hats\" id=\"{Second}\" /></mods>"));
        Assert.Equal([First], ModRules.Ids($"<package path=\"C:/Users/me/AppData/Local/Daedalic Entertainment GmbH/Barotrauma/WorkshopMods/Installed/{First}/filelist.xml\" />"));
        Assert.Empty(ModRules.Ids("https://store.steampowered.com/app/602960/Barotrauma/ and 12 mods"));
    }

    [Fact]
    public void TheFileIsWhatTheGameReads()
    {
        var file = XDocument.Parse(ModRules.File("Our \"best\" <list>", [(First, "Lua & friends"), (Second, "Hats\u0001")]));
        Assert.Equal("mods", file.Root!.Name.LocalName);
        Assert.Equal("Our \"best\" <list>", file.Root.Attribute("name")!.Value);
        Assert.Equal(["Vanilla", "Workshop", "Workshop"], file.Root.Elements().Select(element => element.Name.LocalName));
        Assert.Equal([First, Second], file.Root.Elements("Workshop").Select(element => element.Attribute("id")!.Value));
        Assert.Equal("Lua & friends", file.Root.Elements("Workshop").First().Attribute("name")!.Value);
        // What HappyMix wrote it also reads.
        Assert.Equal([First, Second], ModRules.Ids(file.ToString()));
        Assert.Equal("Діти глибин 2.xml", ModRules.FileName(" Діти: глибин/2 "));
        Assert.Equal("HappyMix.xml", ModRules.FileName("???"));
    }

    [Fact]
    public void DescriptionsLoseTheirMarkup()
    {
        Assert.Equal("Big news Read here", ModRules.About("[h1]Big news[/h1]\r\n[img]https://a.b/c.png[/img] [url=https://a.b]Read here[/url] https://a.b/c"));
        Assert.True(ModRules.About(new string('a', 100) + " " + string.Join(' ', Enumerable.Repeat("word", 100))).Length <= 221);
    }

    [Fact]
    public async Task ModsAreAddedOrderedJudgedAndRemoved()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        var admin = await fixture.SignInAsync(Admin);
        fixture.Workshop.Has[Collection] = [First, Second];

        // A collection, one mod more and something of another game.
        var added = await (await member.PostAsJsonAsync(Address, new { text = $"?id={Collection} ?id={Third} ?id=7777777777" })).Content.ReadFromJsonAsync<ModsAdded>(JsonSerializerOptions.Web);
        Assert.Equal(new ModsAdded(3, 0, 1, 0), added);
        added = await (await member.PostAsJsonAsync(Address, new { text = First })).Content.ReadFromJsonAsync<ModsAdded>(JsonSerializerOptions.Web);
        Assert.Equal(new ModsAdded(0, 1, 0, 0), added);
        Assert.Equal([First, Second, Third], await IdsAsync(member));

        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync(Address + "/order", new { modIds = new[] { Third, First, Second } })).StatusCode);
        Assert.Equal([Third, First, Second], await IdsAsync(member));
        // Someone who saw another list doesn't lose anybody's mod.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PutAsJsonAsync(Address + "/order", new { modIds = new[] { Third, First } })).StatusCode);

        await member.PutAsJsonAsync($"{Address}/{First}/vote", new { @for = true });
        await admin.PutAsJsonAsync($"{Address}/{First}/vote", new { @for = false });
        await admin.PostAsJsonAsync($"{Address}/{First}/notes", new { text = " Breaks saves? " });
        await member.PutAsJsonAsync(Address + "/mine", new { have = new[] { First, Second }, haveNot = Array.Empty<string>() });
        var mod = (await ModsAsync(member))[1];
        Assert.Equal(["1"], Texts(mod, "for"));
        Assert.Equal(["2"], Texts(mod, "against"));
        Assert.Equal(["1"], Texts(mod, "owners"));
        var note = Assert.Single(mod.GetProperty("notes").EnumerateArray());
        Assert.Equal("Breaks saves?", note.GetProperty("text").GetString());
        Assert.False(note.GetProperty("canRemove").GetBoolean());
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await member.DeleteAsync($"{Address}/notes/{note.GetProperty("id").GetString()}")).StatusCode);
        await member.PutAsJsonAsync($"{Address}/{First}/vote", new { @for = (bool?)null });
        await member.PutAsJsonAsync(Address + "/mine", new { have = Array.Empty<string>(), haveNot = new[] { First } });
        mod = (await ModsAsync(member))[1];
        Assert.Empty(Texts(mod, "for"));
        Assert.Empty(Texts(mod, "owners"));
        Assert.Equal(HttpStatusCode.BadRequest, (await member.PostAsJsonAsync($"{Address}/{First}/notes", new { text = " " })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await member.PutAsJsonAsync($"{Address}/7777777777/vote", new { @for = true })).StatusCode);

        // A moderator may remove what others added; others may not.
        await admin.PostAsJsonAsync(Address, new { text = "?id=2222222222" });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await member.DeleteAsync(Address + "/2222222222")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"{Address}/{First}")).StatusCode);
        Assert.Equal([Third, Second, "2222222222"], await IdsAsync(member));
        // With it went what was said about it.
        await member.PostAsJsonAsync(Address, new { text = First });
        Assert.Empty((await ModsAsync(member))[3].GetProperty("notes").EnumerateArray());

        var file = await member.GetFromJsonAsync<JsonElement>(Address + "/file");
        Assert.Equal("HappyMix.xml", file.GetProperty("name").GetString());
        Assert.Equal([Third, Second, "2222222222", First], ModRules.Ids(file.GetProperty("content").GetString()!));
    }

    [Fact]
    public async Task AGroupsListIsForItsMembers()
    {
        await using var fixture = await CreateAsync();
        var groups = fixture.Services.GetRequiredService<IGuildGroupStore>();
        await groups.UpdateAsync(Server, "Divers", _ => new GuildGroup("Divers", Organizer, [Organizer, Member], []));
        var id = (await groups.ListAsync(Server)).Single(group => group.Name == "Divers").Id;
        var member = await fixture.SignInAsync(Member);
        await member.PostAsJsonAsync($"{Address}?groupId={id}", new { text = First });
        await member.PutAsJsonAsync(Address + "/mine", new { have = new[] { First }, haveNot = Array.Empty<string>() });

        var page = await member.GetFromJsonAsync<JsonElement>($"{Address}?groupId={id}");
        Assert.Equal(1, page.GetProperty("mods").GetArrayLength());
        Assert.Equal(["1", "5"], Texts(page, "people").Order());
        Assert.Equal([0, 1], page.GetProperty("lists").EnumerateArray().Select(list => list.GetProperty("count").GetInt32()));
        Assert.Empty(await IdsAsync(member));

        // Not in the group: no list, no file, no changes.
        var admin = await fixture.SignInAsync(Admin);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.GetAsync($"{Address}?groupId={id}")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.GetAsync($"{Address}/file?groupId={id}")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.PostAsJsonAsync($"{Address}?groupId={id}", new { text = Second })).StatusCode);
        // Its organizer may remove what a member added.
        Assert.Equal(HttpStatusCode.NoContent, (await (await fixture.SignInAsync(Organizer)).DeleteAsync($"{Address}/{First}?groupId={id}")).StatusCode);
    }

    [Fact]
    public async Task ACollectionIsComparedWithTheList()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        fixture.Workshop.Has[Collection] = [First, Third];
        await member.PostAsJsonAsync(Address, new { text = $"{First} {Second}" });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await member.PutAsJsonAsync(Address + "/collection", new { link = First })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await member.PutAsJsonAsync(Address + "/collection", new { link = "https://steamcommunity.com/sharedfiles/filedetails/?id=" + Collection })).StatusCode);
        var collection = (await member.GetFromJsonAsync<JsonElement>(Address)).GetProperty("collection");
        Assert.Equal([Second], Texts(collection, "missing"));
        Assert.Equal([Third], Texts(collection, "extra"));
        await member.PutAsJsonAsync(Address + "/collection", new { link = (string?)null });
        Assert.Equal(JsonValueKind.Null, (await member.GetFromJsonAsync<JsonElement>(Address)).GetProperty("collection").ValueKind);
    }

    [Fact]
    public async Task WhenSteamIsSilentTheListStays()
    {
        await using var fixture = await CreateAsync();
        var member = await fixture.SignInAsync(Member);
        await member.PostAsJsonAsync(Address, new { text = First });
        // What was read long ago is asked anew.
        var store = fixture.Services.GetRequiredService<IModStore>();
        var known = (await store.KnownAsync([First]))[First].Mod;
        await store.LearnAsync([known], DateTimeOffset.UnixEpoch);
        fixture.Workshop.Silent = true;
        Assert.Equal("Mod " + First, (await ModsAsync(member))[0].GetProperty("title").GetString());
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await member.PostAsJsonAsync(Address, new { text = Second })).StatusCode);

        // Gone from Steam: it keeps its name, and everyone sees that it is gone.
        fixture.Workshop.Silent = false;
        fixture.Workshop.Gone.Add(First);
        var mod = (await ModsAsync(member))[0];
        Assert.True(mod.GetProperty("gone").GetBoolean());
        Assert.Equal("Mod " + First, mod.GetProperty("title").GetString());
    }

    [Fact]
    public async Task SteamIsReadWithoutAKey()
    {
        var steam = new FakeSteam();
        var workshop = Workshop(steam);
        var mods = (await workshop.ModsAsync([First, "1", "9"], default))!;
        Assert.Equal([First, "1"], mods.Select(mod => mod.Id));
        Assert.Equal(new WorkshopMod(First, "Lua", "For mods", "https://images.steamusercontent.com/ugc/1/", 201959356, DateTimeOffset.FromUnixTimeSeconds(1797432169), "76561198067985351", null, [], [], false),
            mods[0] with { Tags = [], Needs = [] });
        Assert.Equal(["Library"], mods[0].Tags);
        Assert.True(mods[1].Gone);
        Assert.All(steam.Asked, address => Assert.DoesNotContain("key=", address, StringComparison.Ordinal));
        // A collection's own order; what isn't one is left out, as are collections inside it.
        var collections = (await workshop.CollectionsAsync([Collection, First], default))!;
        Assert.Equal([Second, First], Assert.Single(collections).Value);
    }

    [Fact]
    public async Task WithAKeyTheModsItNeedsAreKnownAndSilenceIsRemembered()
    {
        var steam = new FakeSteam();
        var workshop = Workshop(steam, "secret");
        Assert.Equal([Third], (await workshop.ModsAsync([First], default))![0].Needs);
        steam.Down = true;
        Assert.Null(await workshop.ModsAsync([First], default));
        int asked = steam.Asked.Count;
        Assert.Null(await workshop.CollectionsAsync([First], default));
        Assert.Equal(asked, steam.Asked.Count);
    }

    [Fact]
    public void DiscordShowsTheFirstModsAndCountsTheRest()
    {
        ModRow Row(int index) => new((2000000000 + index).ToString(System.Globalization.CultureInfo.InvariantCulture), $"[Mod] {index}", "", null, null, null, 0, null, [], [], false, 1, [], [], index == 0 ? [1] : [], [], false);
        var embed = BarotraumaModule.ModsEmbed(new ModsPage([], Enumerable.Range(0, 40).Select(Row).ToArray(), [1, 2], null, 1, 200), "en");
        Assert.Contains("1. [(Mod) 0](https://steamcommunity.com/sharedfiles/filedetails/?id=2000000000) · 1/2", embed.Description, StringComparison.Ordinal);
        Assert.EndsWith("…and 15 more", embed.Description, StringComparison.Ordinal);
        Assert.InRange(embed.Description.Length, 100, 4096);
        Assert.Equal("There are no mods in this list yet.", BarotraumaModule.ModsEmbed(new ModsPage([], [], [], null, 1, 200), "en").Description);
    }

    private static async Task<JsonElement[]> ModsAsync(HttpClient client) => (await client.GetFromJsonAsync<JsonElement>(Address)).GetProperty("mods").EnumerateArray().ToArray();
    private static async Task<string[]> IdsAsync(HttpClient client) => (await ModsAsync(client)).Select(mod => mod.GetProperty("id").GetString()!).ToArray();
    private static string[] Texts(JsonElement item, string name) => item.GetProperty(name).EnumerateArray().Select(value => value.GetString()!).ToArray();

    private static SteamWorkshop Workshop(FakeSteam steam, string? key = null) => new(steam, new ConfigurationBuilder().AddInMemoryCollection([new("Steam:ApiKey", key)]).Build(), new NoNames(), NullLogger<SteamWorkshop>.Instance);

    private sealed class NoNames : ISteamDirectory
    {
        public bool CanImport => false;
        public Task<string?> ResolveAsync(string input, CancellationToken cancellationToken) => Task.FromResult<string?>(null);
        public Task<SteamLibrary> GetOwnedGamesAsync(string steamId, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<string?> VerifySignInAsync(IReadOnlyDictionary<string, string> response, string returnTo, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<IReadOnlyDictionary<string, string>> GetPlayingAsync(IReadOnlyCollection<string> steamIds, CancellationToken cancellationToken) => throw new NotSupportedException();
    }

    private sealed class FakeSteam : HttpMessageHandler, IHttpClientFactory
    {
        public List<string> Asked { get; } = [];
        public bool Down { get; set; }
        public HttpClient CreateClient(string name) => new(this, false);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked.Add(request.RequestUri!.AbsoluteUri);
            string body = request.RequestUri.AbsolutePath switch
            {
                var path when path.Contains("GetPublishedFileDetails", StringComparison.Ordinal) => $$$$"""
                    {"response":{"result":1,"publishedfiledetails":[
                    {"publishedfileid":"{{{{First}}}}","result":1,"creator":"76561198067985351","consumer_app_id":602960,"file_size":"201959356","preview_url":"https://images.steamusercontent.com/ugc/1/","title":"Lua","description":"[b]For mods[/b]","time_updated":1797432169,"banned":0,"tags":[{"tag":"Library"}]},
                    {"publishedfileid":"1","result":9},
                    {"publishedfileid":"9","result":1,"consumer_app_id":730,"title":"A map"}]}}
                    """,
                var path when path.Contains("GetCollectionDetails", StringComparison.Ordinal) => $$$$"""
                    {"response":{"result":1,"collectiondetails":[{"publishedfileid":"{{{{First}}}}","result":9},{"publishedfileid":"{{{{Collection}}}}","result":1,"children":[
                    {"publishedfileid":"{{{{First}}}}","sortorder":2,"filetype":0},{"publishedfileid":"{{{{Second}}}}","sortorder":1,"filetype":0},{"publishedfileid":"5","sortorder":3,"filetype":2}]}]}}
                    """,
                _ => $$$$"""{"response":{"publishedfiledetails":[{"publishedfileid":"{{{{First}}}}","children":[{"publishedfileid":"{{{{Third}}}}"}]}]}}"""
            };
            return Task.FromResult(new HttpResponseMessage(Down ? HttpStatusCode.BadGateway : HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }
}

/// <summary>The Workshop: every number is a mod of the game, but for those that start with 7.</summary>
internal sealed class FakeWorkshop : IWorkshop
{
    public Dictionary<string, string[]> Has { get; } = [];
    public HashSet<string> Gone { get; } = [];
    public bool Silent { get; set; }

    public Task<IReadOnlyList<WorkshopMod>?> ModsAsync(IReadOnlyCollection<string> ids, CancellationToken cancellationToken) => Task.FromResult<IReadOnlyList<WorkshopMod>?>(Silent ? null
        : ids.Where(id => id[0] != '7').Select(id => Gone.Contains(id) ? new WorkshopMod(id, id, "", null, 0, DateTimeOffset.UnixEpoch, null, null, [], [], true)
            : new WorkshopMod(id, "Mod " + id, "What it does", null, 1024, DateTimeOffset.UnixEpoch, null, "Somebody", ["Item"], [], false)).ToArray());

    public Task<IReadOnlyDictionary<string, IReadOnlyList<string>>?> CollectionsAsync(IReadOnlyCollection<string> ids, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyDictionary<string, IReadOnlyList<string>>?>(Silent ? null : Has.Where(pair => ids.Contains(pair.Key)).ToDictionary(pair => pair.Key, pair => (IReadOnlyList<string>)pair.Value));
}
