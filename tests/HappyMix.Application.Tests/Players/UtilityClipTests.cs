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

    [Fact]
    public void AreasStayInsideThePicture()
    {
        Assert.Null(PositionArea.From(0.1, 0.1, 0, 0.2));
        Assert.Null(PositionArea.From(null, 0.1, 0.2, 0.2));
        var rect = PositionArea.From(0.9, -1, 0.5, 0.5)!;
        Assert.Equal((0.9, 0.0, 0.1, 0.5), (rect.X, rect.Y, Math.Round(rect.W, 4), rect.H));
    }

    [Theory]
    [InlineData("0.1,0.1 0.3,0.1 0.2,0.4", 3)]
    [InlineData("0.1,0.1 0.3,0.1 0.2,0.4 0.1,0.1", 3)] // the closing point repeats the first
    [InlineData("-1,0.5 2,0.5 0.5,0.9", 3)] // kept inside the picture
    public void ShapesAreReadAsInvariantText(string text, int points)
    {
        var area = PositionArea.Parse(text);
        Assert.NotNull(area);
        Assert.Equal(points, area.Points.Count);
        Assert.Equal(area.Shape, PositionArea.Parse(area.Shape)!.Shape);
    }

    [Theory]
    [InlineData("")]
    [InlineData("0.1,0.1 0.3,0.1")] // two points
    [InlineData("0,1,0.1 0.3,0.1 0.2,0.4")] // comma decimals
    [InlineData("0.1,0.1 0.1001,0.1 0.1002,0.1001")] // too small to see
    public void BrokenShapesAreRejected(string text) => Assert.Null(PositionArea.Parse(text));

    [Fact]
    public void ShapesKnowWhatIsInside()
    {
        var triangle = PositionArea.Parse("0.1,0.1 0.5,0.1 0.1,0.5")!;
        Assert.True(triangle.Contains(0.15, 0.15));
        Assert.False(triangle.Contains(0.45, 0.45));
        Assert.Equal(0.2333, Math.Round(triangle.CenterX, 4));
    }

    [Fact]
    public void PositionsMergeBuiltInNamesTranslationsAndHiddenOnes()
    {
        var saved = new UtilityPosition[]
        {
            new("mirage", "jungle", "Джунглі", null, PositionArea.Rect(0.1, 0.1, 0.1, 0.1)),
            new("mirage", "Window", Hidden: true),
            new("mirage", "Ledge")
        };
        var positions = UtilityMaps.Positions("mirage", saved);
        var jungle = positions.Single(position => position.Name.Equals("Jungle", StringComparison.OrdinalIgnoreCase));
        Assert.True(jungle.BuiltIn);
        Assert.Equal("Джунглі", jungle.DisplayName("uk"));
        Assert.Equal(jungle.Name, jungle.DisplayName("ru"));
        Assert.NotNull(jungle.Area);
        Assert.DoesNotContain(positions, position => position.Name == "Window");
        Assert.Contains(positions, position => position.Name == "Ledge" && !position.BuiltIn);
        Assert.True(jungle.Matches("джун"));
    }

    [Fact]
    public async Task RenamingAPositionUpdatesLineupsAndHidesTheOldCallout()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IUtilityStore>();
        var clip = new UtilityClip(Guid.NewGuid(), 7, ClipProvider.TikTok, "1", "u", "mirage", UtilitySide.T, UtilityKind.Smoke, "Window", "jungle", null, null, 3,
            DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));
        await store.AddAsync(clip, CancellationToken.None);
        await store.SavePositionAsync(7, new UtilityPosition("mirage", "Mid Window", "Вікно", "Окно", PositionArea.Parse("0.4,0.4 0.5,0.4 0.45,0.45")), "Window", 3,
            CancellationToken.None);
        var saved = await store.PositionsAsync(7, CancellationToken.None);
        var positions = UtilityMaps.Positions("mirage", saved);
        Assert.DoesNotContain(positions, position => position.Name == "Window");
        var renamed = positions.Single(position => position.Name == "Mid Window");
        Assert.Equal(("Вікно", "Окно", 0.4), (renamed.NameUk, renamed.NameRu, renamed.Area!.X));
        Assert.Equal("Mid Window", (await store.ListAsync(7, CancellationToken.None)).Single().Landing);

        await store.RemovePositionAsync(7, "mirage", "Jungle", builtIn: true, 3, CancellationToken.None);
        Assert.DoesNotContain(UtilityMaps.Positions("mirage", await store.PositionsAsync(7, CancellationToken.None)), position => position.Name == "Jungle");
        await store.AddPositionAsync(7, "mirage", "Jungle", 3, CancellationToken.None);
        Assert.Contains(UtilityMaps.Positions("mirage", await store.PositionsAsync(7, CancellationToken.None)), position => position.Name == "Jungle");
    }

    [Fact]
    public async Task MapPicturesAreSavedReplacedAndRemoved()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IUtilityStore>();
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4, 5];
        await store.SetMapImageAsync(7, "mirage", "image/png", png, CancellationToken.None);
        Assert.Equal(png, (await store.MapImageAsync(7, "mirage", CancellationToken.None))!.Data);
        Assert.True((await store.MapImagesAsync(7, CancellationToken.None)).ContainsKey("mirage"));
        await store.SetMapImageAsync(7, "mirage", null, null, CancellationToken.None);
        Assert.Null(await store.MapImageAsync(7, "mirage", CancellationToken.None));
        Assert.Equal("image/png", HappyMix.Bot.Web.DashboardController.ImageType(png));
        Assert.Null(HappyMix.Bot.Web.DashboardController.ImageType("<svg></svg>"u8));
    }
}
