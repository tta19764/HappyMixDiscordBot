using System.Text.Json;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Abstractions.Watch;
using HappyMix.Application.Guilds;
using HappyMix.Application.Tests.Polls;
using HappyMix.Application.Watch;
using HappyMix.Bot.Jobs;
using HappyMix.Infrastructure.Steam;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

/// <summary>v0.1.23: charts with grid lines, Steam names, group pictures, a personal watch list and birthday messages.</summary>
public sealed class ProfileExtrasTests
{
    [Fact]
    public void SteamNamesAndPicturesAreRead()
    {
        using var summaries = JsonDocument.Parse("""
            {"response":{"players":[{"steamid":"76561198000000001","personaname":"Kai","avatarfull":"https://avatars.steamstatic.com/k_full.jpg"},
              {"steamid":"76561198000000002","personaname":"Mira","avatarfull":"http://insecure.test/a.jpg"},{"steamid":"bad","personaname":"X"}]}}
            """);
        var personas = SteamDirectory.ParsePersonas(summaries.RootElement).ToDictionary(pair => pair.SteamId, pair => pair.Persona);
        Assert.Equal(2, personas.Count);
        Assert.Equal("https://avatars.steamstatic.com/k_full.jpg", personas["76561198000000001"].AvatarUrl);
        Assert.Null(personas["76561198000000002"].AvatarUrl);
    }

    [Fact]
    public async Task GroupPicturesAreSavedReplacedAndRemoved()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IGroupImageStore>();
        var group = Guid.NewGuid();
        var at = new DateTimeOffset(2026, 12, 4, 10, 0, 0, TimeSpan.Zero);
        await store.SetAsync(1, group, new GroupImage("image/png", [1, 2, 3], at));
        await store.SetAsync(1, group, new GroupImage("image/webp", [4, 5], at.AddHours(1)));
        var saved = await store.GetAsync(1, group);
        Assert.Equal("image/webp", saved!.ContentType);
        Assert.Equal([4, 5], saved.Data);
        Assert.Equal(at.AddHours(1), (await store.StampsAsync(1))[group]);
        Assert.Empty(await store.StampsAsync(2));
        await store.SetAsync(1, group, null);
        Assert.Null(await store.GetAsync(1, group));
    }

    [Fact]
    public async Task BirthdayMessagesAreSetOncePerYearAndSkipYourOwn()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IBirthdayStore>();
        await store.SetAlertsAsync(1, 7, [3]);
        await store.SetAlertsAsync(1, 7, [30, 1, 0, 1]);
        await store.SetAlertsAsync(2, 8, [0]);
        Assert.Equal([0, 1, 30], await store.GetAlertsAsync(1, 7));
        Assert.Equal(4, (await store.AlertsAsync()).Count);
        await store.SetAlertsAsync(2, 8, []);
        Assert.Empty(await store.GetAlertsAsync(2, 8));

        // Each chosen time sends its own message once a year.
        Assert.True(await store.MarkSentAsync(1, 7, 9, 2026, 30));
        Assert.False(await store.MarkSentAsync(1, 7, 9, 2026, 30));
        Assert.True(await store.MarkSentAsync(1, 7, 9, 2026, 0));
        Assert.True(await store.MarkSentAsync(1, 7, 9, 2027, 30));

        var today = new DateOnly(2026, 12, 4);
        Birthday[] all = [new(7, 12, 5), new(9, 12, 5), new(10, 12, 4), new(11, 1, 1)];
        Assert.Equal([9UL], SendBirthdayAlertsJob.Due(all, 7, today, 1).Select(birthday => birthday.UserId));
        Assert.Equal([10UL], SendBirthdayAlertsJob.Due(all, 7, today, 0).Select(birthday => birthday.UserId));
        Assert.Equal([11UL], SendBirthdayAlertsJob.Due(all, 7, new DateOnly(2026, 12, 29), 3).Select(birthday => birthday.UserId));
        Assert.Contains("Kai", SendBirthdayAlertsJob.Text("en", "HappyMix", ["Kai"], 3, new DateOnly(2026, 12, 7)), StringComparison.Ordinal);
    }

    [Fact]
    public async Task PersonalWatchListIsOnlyYoursAndWorksInEveryServer()
    {
        using var fixture = await PollTests.Fixture.CreateAsync();
        var mine = PersonalWatchlist.IdFor(PollTests.Kai);
        Assert.NotEqual(mine, PersonalWatchlist.IdFor(PollTests.Organizer));
        var kai = new GroupActor(PollTests.Guild, PollTests.Kai, false);
        var item = (await fixture.Sender.Send(new AddWatchItemCommand(kai, mine, "series", FakeCatalog.Series.Ref, null, null))).Value;
        Assert.Equal(0UL, item.GuildId);
        item = (await fixture.Sender.Send(new UpdateWatchItemCommand(kai, mine, item.Id, NextEpisode: true))).Value;
        Assert.Equal((1, 2, WatchStatus.Watching), (item.Season, item.Episode, item.Status));

        // The same list from another server; nobody else can see or change it.
        var elsewhere = (await fixture.Sender.Send(new GetWatchlistQuery(kai with { GuildId = 999 }, mine))).Value;
        Assert.True(elsewhere.CanEdit);
        Assert.Single(elsewhere.Entries);
        var organizer = new GroupActor(PollTests.Guild, PollTests.Organizer, true);
        Assert.True((await fixture.Sender.Send(new GetWatchlistQuery(organizer, mine))).IsFailure);
        Assert.True((await fixture.Sender.Send(new RemoveWatchItemCommand(organizer, mine, item.Id))).IsFailure);
        Assert.True((await fixture.Sender.Send(new RemoveWatchItemCommand(kai, mine, item.Id))).Value);
    }
}
