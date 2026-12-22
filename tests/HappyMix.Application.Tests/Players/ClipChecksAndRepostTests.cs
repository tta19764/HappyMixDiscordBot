using HappyMix.Application.Abstractions.Guilds;
using System.Net;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Clips;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Bot.Services;
using HappyMix.Infrastructure.Clips;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

/// <summary>The daily check of Outplayed clips and the text of a clip posted in a channel.</summary>
public sealed class ClipChecksAndRepostTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

    private static OutplayedClip Clip(string id, int? length = 30) => new(1, id, "phasmophobia", "Phasmophobia", "https://outplayed.tv/phasmophobia/" + id,
        10, 10, 100, 20, Start, "https://uploads.outplayed.tv/old.mp4", null, length);

    private static ClipFilter All => new(20, ClipView.All, null);

    [Fact]
    public async Task MissingClipsAreHiddenAfterTwoChecksAndComeBackWhenFound()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IClipStore>();
        await store.AddAsync(Clip("a"));
        await store.AddAsync(Clip("b", length: null));
        var media = new FakeMedia { ["a"] = new(ClipReach.Missing), ["b"] = new(ClipReach.Reachable, new("https://uploads.outplayed.tv/new.mp4", "https://uploads.outplayed.tv/b.jpg", 41)) };
        var clock = new MutableClock(Start.AddDays(1));
        var handlers = new ClipHandlers(store, media, new NoArt(), clock);

        var first = (await handlers.Handle(new CheckClipsCommand(10), default)).Value;
        Assert.Equal(new ClipCheckRun(2, 1, false), first);
        Assert.Equal(2, (await store.ListAsync(1, All, null, 0, 10)).Total);
        var b = await store.GetAsync(1, "b");
        Assert.Equal("https://uploads.outplayed.tv/new.mp4", b!.VideoUrl);
        Assert.Equal(41, b.LengthSeconds);
        Assert.Equal([("a", false), ("b", true)], media.Asked.Order());

        // Checked less than a day ago: nothing is due.
        clock.Now = Start.AddDays(1).AddHours(5);
        Assert.Equal(0, (await handlers.Handle(new CheckClipsCommand(10), default)).Value.Checked);

        clock.Now = Start.AddDays(2);
        await handlers.Handle(new CheckClipsCommand(10), default);
        Assert.Equal(["b"], (await store.ListAsync(1, All, null, 0, 10)).Clips.Select(entry => entry.Clip.ClipId));
        Assert.Null(await store.GetAsync(1, "a"));
        Assert.True(await store.ExistsAsync(1, "a"));

        media["a"] = new(ClipReach.Reachable, new(null, null));
        clock.Now = Start.AddDays(3);
        await handlers.Handle(new CheckClipsCommand(10), default);
        Assert.Equal(2, (await store.ListAsync(1, All, null, 0, 10)).Total);
        Assert.Equal("https://uploads.outplayed.tv/old.mp4", (await store.GetAsync(1, "a"))!.VideoUrl);
    }

    [Fact]
    public async Task AServerChoosesHowManyMissesHideAClip()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IClipStore>();
        var rules = database.Services.GetRequiredService<IServerRulesStore>();
        await rules.SaveAsync(new ServerRules(1, ClipMisses: 1));
        await store.AddAsync(Clip("a"));
        var handlers = new ClipHandlers(store, new FakeMedia { ["a"] = new(ClipReach.Missing) }, new NoArt(), new MutableClock(Start.AddDays(1)), rules);
        await handlers.Handle(new CheckClipsCommand(10), default);
        Assert.Null(await store.GetAsync(1, "a"));
    }

    [Fact]
    public async Task WhenNearlyEveryClipLooksGoneNothingIsHidden()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IClipStore>();
        var media = new FakeMedia();
        foreach (string id in new[] { "a", "b", "c", "d", "e" })
        {
            await store.AddAsync(Clip(id));
            media[id] = new(ClipReach.Missing);
        }
        var clock = new MutableClock(Start.AddDays(1));
        var handlers = new ClipHandlers(store, media, new NoArt(), clock);
        Assert.True((await handlers.Handle(new CheckClipsCommand(10), default)).Value.Outage);
        clock.Now = Start.AddDays(2);
        await handlers.Handle(new CheckClipsCommand(10), default);
        Assert.Equal(5, (await store.ListAsync(1, All, null, 0, 10)).Total);
    }

    [Theory]
    [InlineData(4, 4, false)]
    [InlineData(5, 3, false)]
    [InlineData(5, 4, true)]
    [InlineData(100, 79, false)]
    [InlineData(100, 80, true)]
    public void OutageNeedsFiveChecksAndFourInFiveMissing(int checkedCount, int missing, bool outage) =>
        Assert.Equal(outage, ClipChecks.LooksLikeOutage(checkedCount, missing));

    [Theory]
    [InlineData(HttpStatusCode.NotFound, true)]
    [InlineData(HttpStatusCode.Gone, true)]
    [InlineData(HttpStatusCode.InternalServerError, false)]
    [InlineData(HttpStatusCode.TooManyRequests, false)]
    public void OnlyNotFoundAndGoneMeanMissing(HttpStatusCode status, bool missing) =>
        Assert.Equal(missing, OutplayedMediaReader.Missing(status));

    [Fact]
    public void RepostNamesWhoPostedAndWhoShared()
    {
        var clip = Clip("kkQrvW");
        Assert.Equal("🎬 **Phasmophobia** clip by <@20> · shared by <@30>\nhttps://outplayed.tv/phasmophobia/kkQrvW", OutplayedClipWatcher.RepostText(clip, 30, "en"));
        Assert.Equal("🎬 **Phasmophobia** clip by <@20>\nhttps://outplayed.tv/phasmophobia/kkQrvW", OutplayedClipWatcher.RepostText(clip, 20, "en"));
        Assert.StartsWith("🎬 Кліп **Phasmophobia** від <@20>", OutplayedClipWatcher.RepostText(clip, 30, "uk"), StringComparison.Ordinal);
    }

    private sealed class FakeMedia : Dictionary<string, ClipCheck>, IOutplayedMedia
    {
        public List<(string Id, bool WithLength)> Asked { get; } = [];

        public Task<OutplayedMedia?> GetAsync(string url, CancellationToken cancellationToken = default) => Task.FromResult<OutplayedMedia?>(null);

        public Task<ClipCheck> CheckAsync(string url, bool withLength, CancellationToken cancellationToken = default)
        {
            string id = url[(url.LastIndexOf('/') + 1)..];
            Asked.Add((id, withLength));
            return Task.FromResult(this[id]);
        }
    }

    private sealed class NoArt : IGameArtLookup
    {
        public Task<(bool Found, string? Url)> FindAsync(string gameName, CancellationToken cancellationToken = default) => Task.FromResult((false, (string?)null));
    }

    private sealed class MutableClock(DateTimeOffset now) : IClock
    {
        public DateTimeOffset Now { get; set; } = now;
        public DateTimeOffset UtcNow => Now;
    }
}
