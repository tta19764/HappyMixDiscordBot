using System.Text.Json;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Clips;
using HappyMix.Application.Stats;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Infrastructure.Clips;
using HappyMix.Infrastructure.Stats;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

/// <summary>Games together per kind over a month, and the Outplayed clip library.</summary>
public sealed class ClipsAndGamesTogetherTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

    private static GroupRecap Recap(int number, string? kind) => Recap(number.ToString(System.Globalization.CultureInfo.InvariantCulture), number, kind);

    private static GroupRecap Recap(string id, int number, string? kind) => new(Guid.Empty, StatsGame.Dota2, id, Start.AddHours(number), 1800,
        [new PlayerMatch(1, StatsGame.Dota2, id, Start.AddHours(number), 1800, true, null, null, 0, 0, 0, Kind: kind),
         new PlayerMatch(2, StatsGame.Dota2, id, Start.AddHours(number), 1800, true, null, null, 0, 0, 0, Kind: kind)]);

    [Fact]
    public void GamesTogetherKeepTwentyOfEachKindNewestFirst()
    {
        var recaps = Enumerable.Range(1, 30).Select(id => Recap(id, "ranked"))
            .Concat(Enumerable.Range(31, 25).Select(id => Recap(id, "normal")))
            .Concat(Enumerable.Range(56, 3).Select(id => Recap(id, "turbo")))
            .Concat([Recap(60, null)]);
        var shown = MatchRecaps.Shown(recaps);
        Assert.Equal(20, shown.Count(recap => MatchRecaps.KindOf(recap) == "ranked"));
        Assert.Equal(20, shown.Count(recap => MatchRecaps.KindOf(recap) == "normal"));
        Assert.Equal(3, shown.Count(recap => MatchRecaps.KindOf(recap) == "turbo"));
        Assert.Equal("unknown", MatchRecaps.KindOf(shown[0]));
        Assert.Equal(shown.OrderByDescending(recap => recap.StartedAt), shown);
        // The newest ranked games stay, the oldest go.
        Assert.DoesNotContain(shown, recap => recap.MatchId == "1");
        // Without a saved kind, the whole match tells it.
        var read = Recap(70, null) with { Detail = new MatchDetail(StatsGame.Dota2, "70", 0, [], [], "turbo") };
        Assert.Equal("turbo", MatchRecaps.KindOf(read));
    }

    [Fact]
    public void DotaMatchesKeepTheirKind()
    {
        using var matches = JsonDocument.Parse("""
            [{"match_id":1,"start_time":1000,"player_slot":1,"radiant_win":true,"lobby_type":7,"game_mode":22},
             {"match_id":2,"start_time":1000,"player_slot":1,"radiant_win":true,"lobby_type":0,"game_mode":23},
             {"match_id":3,"start_time":1000,"player_slot":1,"radiant_win":true}]
            """);
        var parsed = GameStatsDirectory.ParseDotaMatches(5, matches.RootElement, new Dictionary<int, (string, string?)>());
        Assert.Equal(["ranked", "turbo", null], parsed.Select(match => match.Kind));
        Assert.StartsWith("date=30&", GameStatsDirectory.MonthMatchesQuery);
    }

    [Fact]
    public void OutplayedLinksGiveTheGameAndClip()
    {
        const string text = "Check out my video! #Phasmophobia | Captured by #Outplayed\nhttps://outplayed.tv/phasmophobia/kkQrvW and again https://outplayed.tv/phasmophobia/kkQrvW";
        var link = Assert.Single(OutplayedLinks.Find(text));
        Assert.Equal(("phasmophobia", "kkQrvW", "https://outplayed.tv/phasmophobia/kkQrvW"), (link.Game, link.ClipId, link.Url));
        Assert.Equal("Phasmophobia", OutplayedLinks.GameName(link.Game, text));
        Assert.Equal("CounterStrike2", OutplayedLinks.GameName("counter-strike-2", "#CounterStrike2 https://outplayed.tv/counter-strike-2/abc"));
        Assert.Equal("League Of Legends", OutplayedLinks.GameName("league_of_legends", null));
        Assert.Empty(OutplayedLinks.Find("https://example.com/phasmophobia/kkQrvW"));
    }

    [Fact]
    public void ClipPagesGiveOnlyOutplayedMedia()
    {
        const string page = """
            <meta property="og:image" content="https://uploads.outplayed.tv/media/a.jpg"/>
            <meta property="og:video:url" content="https://evil.example/a.mp4"/>
            <meta property="og:video:secure_url" content="https://uploads.outplayed.tv/media/a.mp4"/>
            """;
        Assert.Equal(new OutplayedMedia("https://uploads.outplayed.tv/media/a.mp4", "https://uploads.outplayed.tv/media/a.jpg"), OutplayedMediaReader.Parse(page));
        Assert.Equal(new OutplayedMedia(null, null), OutplayedMediaReader.Parse("""<meta property="og:video" content="https://evil.example/a.mp4"/>"""));
    }

    [Fact]
    public async Task TheClipLibraryListsByViewGameAndChannelAndForgetsRemovedClips()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IClipStore>();
        OutplayedClip Clip(string id, string game, ulong channel, ulong message, ulong author, int hour) =>
            new(1, id, game, game == "phasmophobia" ? "Phasmophobia" : "Dota 2", $"https://outplayed.tv/{game}/{id}", channel, channel, message, author,
                Start.AddHours(hour), null, null);
        Assert.True(await store.AddAsync(Clip("a", "phasmophobia", 10, 100, 20, 1)));
        Assert.False(await store.AddAsync(Clip("a", "phasmophobia", 10, 100, 20, 1)));
        await store.AddAsync(Clip("b", "phasmophobia", 10, 101, 21, 2));
        await store.AddAsync(Clip("c", "dota-2", 11, 102, 20, 3));
        var everything = new ClipFilter(20, ClipView.All, null);

        Assert.Equal([("phasmophobia", "Phasmophobia", 2), ("dota-2", "Dota 2", 1)],
            (await store.GamesAsync(1, everything)).Select(game => (game.Game, game.Name, game.Count)));
        var (clips, total) = await store.ListAsync(1, everything, "phasmophobia", 0, 1);
        Assert.Equal(("b", 2), (Assert.Single(clips).Clip.ClipId, total));
        // Only clips from channels the viewer can open; My clips are the viewer's own.
        Assert.Equal(["b", "a"], (await store.ListAsync(1, everything with { Channels = [10] }, null, 0, 10)).Clips.Select(entry => entry.Clip.ClipId));
        Assert.Equal(["c", "a"], (await store.ListAsync(1, everything with { View = ClipView.Mine }, null, 0, 10)).Clips.Select(entry => entry.Clip.ClipId));

        // Personal and server favourites are kept apart.
        await store.SetFavoriteAsync(1, "a", 20, true);
        await store.SetFavoriteAsync(1, "b", 0, true);
        var mine = Assert.Single((await store.ListAsync(1, everything with { View = ClipView.MyFavorites }, null, 0, 10)).Clips);
        Assert.Equal(("a", true, false), (mine.Clip.ClipId, mine.MyFavorite, mine.Favorite));
        var server = Assert.Single((await store.ListAsync(1, everything with { View = ClipView.Favorites }, null, 0, 10)).Clips);
        Assert.Equal(("b", false, true), (server.Clip.ClipId, server.MyFavorite, server.Favorite));
        Assert.Empty((await store.ListAsync(1, new ClipFilter(21, ClipView.MyFavorites, null), null, 0, 10)).Clips);

        // A removed clip leaves every list and isn't saved again; a deleted message takes its clips away.
        Assert.True(await store.RemoveAsync(1, "a"));
        Assert.Null(await store.GetAsync(1, "a"));
        Assert.True(await store.ExistsAsync(1, "a"));
        Assert.False(await store.AddAsync(Clip("a", "phasmophobia", 10, 100, 20, 1)));
        Assert.Empty((await store.ListAsync(1, everything with { View = ClipView.MyFavorites }, null, 0, 10)).Clips);
        Assert.Equal(1, await store.RemoveMessageAsync(1, 102));
        Assert.Equal(1, (await store.ListAsync(1, everything, null, 0, 10)).Total);
    }

    [Fact]
    public void ClipLengthComesFromTheMovieHeader()
    {
        // mvhd version 0: time scale 1000, duration 36275 → 36 s; version 1 uses 64-bit times.
        byte[] v0 = [0, 0, 0, 108, (byte)'m', (byte)'v', (byte)'h', (byte)'d', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x03, 0xE8, 0, 0, 0x8D, 0xB3, .. new byte[80]];
        Assert.Equal(36, OutplayedMediaReader.MovieLength(v0));
        byte[] v1 = [0, 0, 0, 120, (byte)'m', (byte)'v', (byte)'h', (byte)'d', 1, 0, 0, 0, .. new byte[16], 0, 0, 0, 30, 0, 0, 0, 0, 0, 0, 0x0E, 0x10, .. new byte[80]];
        Assert.Equal(120, OutplayedMediaReader.MovieLength(v1));
        Assert.Null(OutplayedMediaReader.MovieLength(new byte[64]));
    }

    [Fact]
    public void GamePicturesNeedTheSameName()
    {
        using var search = JsonDocument.Parse("""
            {"items":[{"name":"Counter-Strike 2 Soundtrack","tiny_image":"https://cdn.example/a.jpg"},{"name":"Counter-Strike 2","tiny_image":"https://cdn.example/b.jpg"}]}
            """);
        Assert.Equal("https://cdn.example/b.jpg", SteamGameArtLookup.Pick(search.RootElement, "CounterStrike2"));
        Assert.Null(SteamGameArtLookup.Pick(search.RootElement, "Valorant"));
    }

    [Fact]
    public void BirthdayTimesTakeTypedDays()
    {
        Assert.Equal([0, 10, 30, 45], HappyMix.Application.Abstractions.Profiles.BirthdayAlert.Parse([30, 0], "45, 10 10"));
        Assert.Empty(HappyMix.Application.Abstractions.Profiles.BirthdayAlert.Parse(null, " ")!);
        Assert.Null(HappyMix.Application.Abstractions.Profiles.BirthdayAlert.Parse(null, "400"));
        Assert.Null(HappyMix.Application.Abstractions.Profiles.BirthdayAlert.Parse(null, "-3"));
        Assert.Null(HappyMix.Application.Abstractions.Profiles.BirthdayAlert.Parse(null, "1,2,3,4,5,6,7,8,9,10,11"));
    }

    [Fact]
    public void ClipFiltersComeFromTheAddress()
    {
        var filters = HappyMix.Bot.Web.ClipFilters.Read("42", "2026-12-10", "2026-12-01", "oldest");
        Assert.Equal((42UL, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 10), true), (filters.Author!.Value, filters.From!.Value, filters.To!.Value, filters.Oldest));
        Assert.Equal(["sender=42", "from=2026-12-01", "to=2026-12-10", "sort=oldest"], filters.Query());
        Assert.False(HappyMix.Bot.Web.ClipFilters.Read("x", "12/01/2026", null, "newest").Any);
    }

    [Fact]
    public async Task ClipsFilterBySenderDaysAndOrderAndShowTheGamePicture()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IClipStore>();
        for (int day = 1; day <= 4; day++)
            await store.AddAsync(new OutplayedClip(1, "c" + day.ToString(System.Globalization.CultureInfo.InvariantCulture), "phasmophobia", "Phasmophobia",
                "https://outplayed.tv/phasmophobia/x", 10, 10, 100UL + (ulong)day, day % 2 == 0 ? 20UL : 21UL, Start.AddDays(day), null, null, 30 + day));
        Assert.False(await store.HasGameArtAsync("phasmophobia"));
        await store.SetGameArtAsync("phasmophobia", "https://cdn.example/p.jpg", Start);
        Assert.True(await store.HasGameArtAsync("phasmophobia"));

        var all = new ClipFilter(20, ClipView.All, null);
        var bySender = await store.ListAsync(1, all with { Author = 21 }, null, 0, 10);
        Assert.Equal(["c3", "c1"], bySender.Clips.Select(entry => entry.Clip.ClipId));
        Assert.Equal("https://cdn.example/p.jpg", bySender.Clips[0].GameImageUrl);
        Assert.Equal(33, bySender.Clips[0].Clip.LengthSeconds);
        var days = await store.ListAsync(1, all with { Since = Start.AddDays(2), Until = Start.AddDays(4), Oldest = true }, null, 0, 10);
        Assert.Equal(["c2", "c3"], days.Clips.Select(entry => entry.Clip.ClipId));
        Assert.Equal([(20UL, 2), (21UL, 2)], (await store.AuthorsAsync(1, all with { Author = 21 })).OrderBy(item => item.UserId).Select(item => (item.UserId, item.Count)));
        Assert.Equal("https://cdn.example/p.jpg", Assert.Single(await store.GamesAsync(1, all)).ImageUrl);
    }
}
