using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Logs;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Activity;
using HappyMix.Application.Settings;
using MediatR;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Api;

/// <summary>The administrators' and the bot owner's pages.</summary>
public sealed class AdminTests
{
    private static Dictionary<string, JsonElement> ByKey(JsonElement page) => page.GetProperty("settings").EnumerateArray().ToDictionary(item => item.GetProperty("key").GetString()!);

    private static readonly string[] OldChannel = ["51"];

    private static object Changes(params (string Key, string Value)[] changes) => new { changes = changes.ToDictionary(change => change.Key, change => change.Value) };

    [Fact]
    public async Task TheBotsSettingsApplyAtOnceAndCanGoBackToUsual()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Owner);
        var configuration = fixture.Services.GetRequiredService<IConfiguration>();
        bool reloaded = false;
        using var watch = configuration.GetReloadToken().RegisterChangeCallback(_ => reloaded = true, null);

        var saved = ByKey(await (await client.PatchAsJsonAsync(Base + "bot/settings", Changes(("logs.days", "30"), ("community.streamLanguages", "UK, en, uk")))).Content.ReadFromJsonAsync<JsonElement>());
        Assert.Equal(("30", "14"), (saved["logs.days"].GetProperty("value").GetString(), saved["logs.days"].GetProperty("default").GetString()));
        Assert.Equal("uk,en", saved["community.streamLanguages"].GetProperty("value").GetString());
        Assert.Equal("30", configuration["Logs:RetentionDays"]);
        Assert.True(reloaded);

        // The usual value isn't kept, so a later change of the configuration file counts again.
        await client.PatchAsJsonAsync(Base + "bot/settings", Changes(("logs.days", "14")));
        Assert.Null(configuration["Logs:RetentionDays"]);
    }

    [Theory]
    [InlineData("logs.days", "0")]
    [InlineData("logs.entries", "many")]
    [InlineData("community.language", "de")]
    [InlineData("releases.server", "101")] // the owner isn't there
    [InlineData("releases.channel", "51")]
    [InlineData("Storage:DatabasePath", "x")]
    public async Task OneWrongBotSettingSavesNothing(string key, string value)
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Owner);
        var response = await client.PatchAsJsonAsync(Base + "bot/settings", Changes(("community.reminder", "45"), (key, value)));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        Assert.Equal("setting:" + key, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
        Assert.Null(fixture.Services.GetRequiredService<IConfiguration>()["EventNotifications:ReminderMinutes"]);
    }

    [Fact]
    public async Task JobsRunWithinTheirLimitsAndOnRequest()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Owner);
        var configuration = fixture.Services.GetRequiredService<IConfiguration>();
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(Base + "bot/jobs/coins", new { minutes = 10 })).StatusCode);
        Assert.Equal("10", configuration["Jobs:coins:Minutes"]);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PutAsJsonAsync(Base + "bot/jobs/coins", new { minutes = 500 })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.PutAsJsonAsync(Base + "bot/jobs/nothing", new { minutes = 5 })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(Base + "bot/jobs/coins", new { minutes = (int?)null })).StatusCode);
        Assert.Null(configuration["Jobs:coins:Minutes"]);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync(Base + "bot/jobs/coins/run", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync(Base + "bot/jobs/nothing/run", null)).StatusCode);
    }

    [Fact]
    public void EveryJobMayKeepItsUsualInterval() =>
        Assert.All(BotJobs.All, job => Assert.InRange(job.Every, job.Min, job.Max));

    [Fact]
    public async Task IdleLeavesOutWhoAndWhatIsNeeded()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Admin);
        var idle = await client.GetFromJsonAsync<JsonElement>(Base + "activity/idle?days=30");
        // Not the bot, the administrator or whoever joined today; not the protected, used or recently posted channel.
        Assert.Equal(["1"], idle.GetProperty("members").EnumerateArray().Select(member => member.GetProperty("userId").GetString()));
        Assert.Equal(["51"], idle.GetProperty("channels").EnumerateArray().Select(channel => channel.GetProperty("id").GetString()));
        Assert.Equal(FakeAdministration.LongAgo.AddDays(5), idle.GetProperty("channels")[0].GetProperty("lastSeen").GetDateTimeOffset());
        Assert.True(idle.GetProperty("tooShort").GetBoolean());

        var result = await (await client.PostAsJsonAsync(Base + "activity/idle/channels/delete", new { ids = OldChannel, idleDays = 30 })).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(1, result.GetProperty("removed").GetInt32());
        Assert.Equal(("channels", Admin, 30), (fixture.Administration.Removed[0].What, fixture.Administration.Removed[0].Admin, fixture.Administration.Removed[0].Days));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Base + "activity/idle/members/remove", new { ids = Array.Empty<string>(), idleDays = 30 })).StatusCode);

        // Without the whole member list, someone's rights may be unknown: nobody is offered.
        fixture.Administration.Census = fixture.Administration.Census with { Complete = false };
        Assert.Equal(0, (await client.GetFromJsonAsync<JsonElement>(Base + "activity/idle?days=30")).GetProperty("members").GetArrayLength());
    }

    [Fact]
    public async Task NobodyIsIdleWhileALinkedAccountIsActive()
    {
        await using var fixture = await CreateAsync();
        fixture.Administration.Census = fixture.Administration.Census with
        {
            Members = [new(Member, FakeAdministration.LongAgo, false, false), new(Organizer, FakeAdministration.LongAgo, false, false)]
        };
        var activity = fixture.Services.GetRequiredService<IActivityStore>();
        await activity.AddMessageAsync(100, Organizer, 50, DateTimeOffset.UtcNow);
        var client = await fixture.SignInAsync(Admin);
        async Task<string[]> IdleAsync() => (await client.GetFromJsonAsync<JsonElement>(Base + "activity/idle?days=30")).GetProperty("members")
            .EnumerateArray().Select(member => member.GetProperty("userId").GetString()!).ToArray();
        Assert.Equal([$"{Member}"], await IdleAsync());

        // Whichever of the two is the main account.
        (await client.PostAsJsonAsync(Base + "account-links", new { primaryId = $"{Organizer}", alternateId = $"{Member}", acknowledge = true })).EnsureSuccessStatusCode();
        Assert.Empty(await IdleAsync());
        var seen = (await fixture.Services.GetRequiredService<ISender>().Send(new GetLastActiveQuery(100))).Value;
        Assert.Equal(seen[Organizer], seen[Member]);
    }

    [Fact]
    public async Task RegularsAreMarkedAndUnmarked()
    {
        await using var fixture = await CreateAsync();
        var client = await fixture.SignInAsync(Admin);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(Base + "membership/regulars/1", new { regular = true })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(Base + "membership/regulars/1", new { regular = true })).StatusCode);
        var board = await client.GetFromJsonAsync<JsonElement>(Base + "membership");
        Assert.Equal("1", board.GetProperty("regulars")[0].GetProperty("userId").GetString());
        Assert.DoesNotContain("1", board.GetProperty("members").EnumerateArray().Select(id => id.GetString()));
        await client.PutAsJsonAsync(Base + "membership/regulars/1", new { regular = false });
        Assert.Equal(0, (await client.GetFromJsonAsync<JsonElement>(Base + "membership")).GetProperty("regulars").GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsJsonAsync(Base + "membership/regulars/77", new { regular = true })).StatusCode);

        Assert.Equal("removed", (await (await client.PostAsJsonAsync(Base + "membership/newcomers/8", new { decision = "temporary" })).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("outcome").GetString());
        Assert.Equal((8UL, Admin, NewcomerDecision.Temporary), fixture.Administration.Decisions[0]);
    }

    [Fact]
    public async Task BotWideLogEntriesAreForTheBotsOwnersOnly()
    {
        await using var fixture = await CreateAsync();
        await fixture.Services.GetRequiredService<ILogStore>().WriteAsync(
        [
            new(0, DateTimeOffset.UtcNow, LogSeverity.Information, "jobs", "Test", "whole bot", null, null, null, null),
            new(0, DateTimeOffset.UtcNow, LogSeverity.Warning, "discord", "Test", "=this server", null, Server, null, null),
            new(0, DateTimeOffset.UtcNow, LogSeverity.Warning, "discord", "Test", "other server", null, OtherServer, null, null)
        ], default);
        static string[] Messages(JsonElement page) => page.GetProperty("lines").EnumerateArray().Select(line => line.GetProperty("message").GetString()!).ToArray();
        var admin = await fixture.SignInAsync(Admin);
        Assert.Equal(["=this server"], Messages(await admin.GetFromJsonAsync<JsonElement>(Base + "logs?botWide=true")));
        var both = await fixture.SignInAsync(OwnerAndAdmin);
        Assert.Contains("whole bot", Messages(await both.GetFromJsonAsync<JsonElement>(Base + "logs?botWide=true")));
        Assert.DoesNotContain("other server", Messages(await both.GetFromJsonAsync<JsonElement>(Base + "logs?botWide=true")));
        string csv = await admin.GetStringAsync(Base + "logs/file?botWide=true");
        Assert.Contains("\"'=this server\"", csv, StringComparison.Ordinal);
        Assert.DoesNotContain("whole bot", csv, StringComparison.Ordinal);
    }

    [Fact]
    public async Task TheMemberPageShowsWhatIsKept()
    {
        await using var fixture = await CreateAsync();
        await fixture.Sender.Send(new SetRegularCommand(Server, Member, true, Admin));
        var admin = await (await fixture.SignInAsync(Admin)).GetFromJsonAsync<JsonElement>(Base + "settings/members/1");
        Assert.Equal("Captain", admin.GetProperty("discord").GetProperty("roles")[0].GetProperty("name").GetString());
        Assert.Equal(JsonValueKind.String, admin.GetProperty("standing").GetProperty("regularSince").ValueKind);
        Assert.False(admin.GetProperty("canChange").GetBoolean());

        var both = await fixture.SignInAsync(OwnerAndAdmin);
        Assert.Equal(HttpStatusCode.NoContent, (await both.PutAsJsonAsync(Base + "settings/members/1/inventory", new { currency = "uah", sharesValue = true })).StatusCode);
        var property = (await both.GetFromJsonAsync<JsonElement>(Base + "settings/members/1")).GetProperty("property");
        Assert.Equal(("uah", true), (property.GetProperty("currency").GetString()!.ToLower(CultureInfo.InvariantCulture), property.GetProperty("sharesValue").GetBoolean()));
        Assert.Equal(HttpStatusCode.NotFound, (await both.GetAsync(Base + "settings/members/77")).StatusCode);
    }
}
