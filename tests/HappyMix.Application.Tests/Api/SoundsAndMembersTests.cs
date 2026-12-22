using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HappyMix.Api;
using HappyMix.Api.Controllers;
using HappyMix.Application.Abstractions.Soundpad;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

/// <summary>The soundpad's sounds and members' own choices, as administrators see them on the new site.</summary>
public sealed class SoundsAndMembersTests
{
    private const string Sounds = Base + "settings/soundpad/sounds", Members = Base + "settings/members";
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 1];

    private static MultipartFormDataContent Form(byte[]? file, byte[]? picture, params (string Name, string Value)[] fields)
    {
        var form = new MultipartFormDataContent();
        if (file is not null)
            form.Add(new ByteArrayContent(file), "file", "air horn.mp3");
        if (picture is not null)
            form.Add(new ByteArrayContent(picture), "picture", "horn.png");
        foreach (var (name, value) in fields)
            form.Add(new StringContent(value), name);
        return form;
    }

    private static async Task<SoundList> ListAsync(HttpClient client) => (await client.GetFromJsonAsync<SoundList>(Sounds, ApiJson.Options))!;

    [Fact]
    public async Task ASoundIsAddedChangedAndDeleted()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Admin);
        var added = await client.PostAsync(Sounds, Form([1, 2], Png, ("price", "5"), ("volume", "120")));
        Assert.Equal(HttpStatusCode.OK, added.StatusCode);
        var sound = Assert.Single((await ListAsync(client)).Sounds);
        // Without a name the file's own is used.
        Assert.Equal(("air horn", 5, 120, true, true), (sound.Name, sound.Price, sound.Volume, sound.Enabled, sound.HasPicture));

        var saved = await client.PutAsync($"{Sounds}/{sound.Id}", Form(null, null, ("name", "Horn"), ("price", "0"), ("volume", "50"), ("enabled", "false"), ("removePicture", "true")));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        sound = Assert.Single((await ListAsync(client)).Sounds);
        Assert.Equal(("Horn", 0, 50, false, false), (sound.Name, sound.Price, sound.Volume, sound.Enabled, sound.HasPicture));

        Assert.Equal("<:pog:123>", Assert.Single((await ListAsync(client)).Emojis).Text);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{Sounds}/{sound.Id}")).StatusCode);
        Assert.Empty((await ListAsync(client)).Sounds);
    }

    [Fact]
    public async Task OnlyTheChosenPartOfASoundIsKept()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Admin);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync(Sounds, Form([1], null, ("cutStart", "3000"), ("cutEnd", "8000")))).StatusCode);
        var sound = Assert.Single((await ListAsync(client)).Sounds);
        Assert.Equal(5000, sound.DurationMs);

        Assert.Equal(HttpStatusCode.OK, (await client.PutAsync($"{Sounds}/{sound.Id}", Form(null, null, ("name", "Horn"), ("cutStart", "1000"), ("cutEnd", "3000")))).StatusCode);
        Assert.Equal(2000, Assert.Single((await ListAsync(client)).Sounds).DurationMs);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsync($"{Sounds}/{sound.Id}", Form(null, null, ("name", "Horn"), ("cutStart", "-1")))).StatusCode);
    }

    [Fact]
    public async Task WrongFilesAndValuesAreRefused()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Admin);
        async Task<HttpStatusCode> Add(MultipartFormDataContent form) => (await client.PostAsync(Sounds, form)).StatusCode;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Add(Form([0], null))); // not audio
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Add(Form([1], [1, 2, 3]))); // not a picture
        Assert.Equal(HttpStatusCode.UnprocessableEntity, await Add(Form([1], null, ("emoji", "nonsense"))));
        Assert.Equal(HttpStatusCode.BadRequest, await Add(Form([1], null, ("price", "-1"))));
        Assert.Equal(HttpStatusCode.BadRequest, await Add(Form(null, null, ("name", "x"))));
        Assert.Empty((await ListAsync(client)).Sounds);
    }

    [Fact]
    public async Task TheVoiceTestNeedsAVoiceChannel()
    {
        await using var fixture = await CreateAsync();
        Assert.Equal(HttpStatusCode.OK, (await (await fixture.SignInAsync(Admin)).PostAsync(Base + "settings/soundpad/test", null)).StatusCode);
        var refused = await (await fixture.SignInAsync(OwnerAndAdmin)).PostAsync(Base + "settings/soundpad/test", null);
        Assert.Equal("Soundpad.NoChannel", (await refused.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task OnlyTheBotsOwnerChangesAMembersChoices()
    {
        await using var fixture = await CreateAsync();
        async Task<(bool CanChange, MemberChoices Row)> Read(HttpClient client)
        {
            var list = (await client.GetFromJsonAsync<MemberChoicesList>(Members, ApiJson.Options))!;
            return (list.CanChange, list.Members.Single(row => row.UserId == Member));
        }
        var admin = await fixture.SignInAsync(Admin);
        var owner = await fixture.SignInAsync(OwnerAndAdmin);
        var (canChange, row) = await Read(admin);
        Assert.False(canChange);
        Assert.Equal((true, true, NotRecorded.Unknown), (row.ShowsPlay, row.UsesDiscord, row.Problem));

        var choice = new PlayChoice(true, true, false);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PutAsJsonAsync($"{Members}/{Member}/play", choice, ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PutAsJsonAsync($"{Members}/{Member}/play", choice, ApiJson.Options)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await owner.PutAsJsonAsync($"{Members}/{Member}/stats", new StatsChoice(true), ApiJson.Options)).StatusCode);
        (canChange, row) = await Read(owner);
        Assert.True(canChange);
        Assert.Equal((false, true, NotRecorded.DiscordOff), (row.UsesDiscord, row.SharesStats, row.Problem));
        Assert.Equal(HttpStatusCode.NotFound, (await owner.PutAsJsonAsync($"{Members}/{Outsider}/play", choice, ApiJson.Options)).StatusCode);
    }
}
