using HappyMix.Application.Abstractions.Utility;
using HappyMix.Application.Tests.Persistence;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

public sealed class UtilityClipTests
{
    [Theory]
    [InlineData("https://vt.kktiktok.com/ZSgMLCWLS/", ClipProvider.TikTok, "vt:ZSgMLCWLS", true)]
    [InlineData("https://vt.tiktok.com/ZSgMLCWLS/", ClipProvider.TikTok, "vt:ZSgMLCWLS", true)]
    [InlineData("https://www.tiktok.com/@petya_kalash2/video/7697966145906724116?_r=1", ClipProvider.TikTok, "7697966145906724116", false)]
    [InlineData("https://www.kkinstagram.com/reel/DZPULkgtZLb/?igsh=bDNiOHR6Mnkydmds", ClipProvider.Instagram, "DZPULkgtZLb", false)]
    [InlineData("https://instagram.com/p/DZPULkgtZLb", ClipProvider.Instagram, "DZPULkgtZLb", false)]
    public void ParsesVideoLinksAndMirrors(string url, ClipProvider provider, string key, bool resolve)
    {
        var link = ClipLinks.Parse(url);
        Assert.NotNull(link);
        Assert.Equal(provider, link.Provider);
        Assert.Equal(key, link.Key);
        Assert.Equal(resolve, link.NeedsResolving);
    }

    [Theory]
    [InlineData("https://youtube.com/watch?v=abc")]
    [InlineData("https://www.tiktok.com/@someone")]
    [InlineData("https://instagram.com/someone")]
    [InlineData("not a link")]
    public void IgnoresOtherLinks(string url) => Assert.Null(ClipLinks.Parse(url));

    [Fact]
    public void FindsEveryLinkInAMessage()
    {
        var links = ClipLinks.FindAll("smoke for window https://vt.kktiktok.com/ZSgMLCWLS/ and <https://www.kkinstagram.com/reel/DZPULkgtZLb/>").ToArray();
        Assert.Equal(["vt:ZSgMLCWLS", "DZPULkgtZLb"], links.Select(link => link.Key));
    }

    [Theory]
    [InlineData("mirage", "mirage")]
    [InlineData("🌴│mirage-utility", "mirage")]
    [InlineData("dust-2", "dust2")]
    [InlineData("Dust II", "dust2")]
    [InlineData("office", "office")]
    public void MapsComeFromChannelNames(string name, string id) => Assert.Equal(id, UtilityMaps.IdFor(name));

    [Fact]
    public void PositionsMergeCalloutsAndSavedNamesIgnoringCase()
    {
        var positions = UtilityMaps.PositionsFor("mirage", [new("mirage", "Window Ledge"), new("mirage", "jungle"), new("inferno", "Pit Box")]);
        Assert.Contains("Window Ledge", positions);
        Assert.Single(positions, name => name.Equals("Jungle", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain("Pit Box", positions);
        Assert.Equal("A B", UtilityMaps.CleanPosition("  A   B "));
    }

    [Fact]
    public void EmbedsNeedAKnownVideo()
    {
        var clip = new UtilityClip(Guid.NewGuid(), 1, ClipProvider.TikTok, "vt:ZSgMLCWLS", "u", "mirage", null, null, null, null, null, null, 1, DateTimeOffset.UtcNow);
        Assert.Null(clip.EmbedUrl);
        Assert.StartsWith("https://www.tiktok.com/player/v1/769", (clip with { VideoKey = "7697966145906724116" }).EmbedUrl, StringComparison.Ordinal);
        Assert.Equal("https://www.instagram.com/reel/DZPULkgtZLb/embed/", (clip with { Provider = ClipProvider.Instagram, VideoKey = "DZPULkgtZLb" }).EmbedUrl);
    }

    [Fact]
    public async Task StoreKeepsOneRowPerVideoAndSavesPositions()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IUtilityStore>();
        var clip = new UtilityClip(Guid.NewGuid(), 7, ClipProvider.TikTok, "123456", "https://vt.tiktok.com/A1b2/", "mirage", null, null, null, null, 9, 10, 3,
            DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));
        Assert.True(await store.AddAsync(clip, CancellationToken.None));
        Assert.False(await store.AddAsync(clip with { Id = Guid.NewGuid(), Url = "other" }, CancellationToken.None));
        Assert.True(await store.UpdateAsync(7, clip.Id, "mirage", UtilitySide.T, UtilityKind.Smoke, "Window", "T Spawn", CancellationToken.None));
        var saved = Assert.Single(await store.ListAsync(7, CancellationToken.None));
        Assert.True(saved.Sorted);
        Assert.Equal(("Window", "T Spawn", 9UL), (saved.Landing, saved.ThrowFrom, saved.ChannelId!.Value));
        await store.AddPositionAsync(7, "mirage", "Window Ledge", 3, CancellationToken.None);
        await store.AddPositionAsync(7, "mirage", "window ledge", 3, CancellationToken.None);
        Assert.Single(await store.PositionsAsync(7, CancellationToken.None));
        Assert.True(await store.RemoveAsync(7, clip.Id, CancellationToken.None));
        Assert.Empty(await store.ListAsync(7, CancellationToken.None));
    }

    [Fact]
    public async Task MapChannelsAreReplacedAsAWhole()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IUtilityStore>();
        await store.SetChannelsAsync(7, [new(100, "mirage"), new(101, "dust2")], CancellationToken.None);
        await store.SetChannelsAsync(7, [new(101, "dust2"), new(102, "office")], CancellationToken.None);
        var channels = await store.ChannelsAsync(7, CancellationToken.None);
        Assert.Equal([(101UL, "dust2"), (102UL, "office")], channels.OrderBy(channel => channel.ChannelId).Select(channel => (channel.ChannelId, channel.Map)));
        Assert.Empty(await store.ChannelsAsync(8, CancellationToken.None));
    }
}
