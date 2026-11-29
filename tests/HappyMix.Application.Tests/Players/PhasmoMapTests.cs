using System.Globalization;
using HappyMix.Application.Phasmophobia;
using HappyMix.Bot.Services;

namespace HappyMix.Application.Tests.Players;

public sealed class PhasmoMapTests
{
    [Fact]
    public void EveryMapHasEachCursedPossessionOnceAndValidCounts()
    {
        Assert.Equal(13, MapDatabase.Maps.Count);
        Assert.Equal(MapDatabase.Maps.Count, MapDatabase.Maps.Select(map => map.Id).Distinct().Count());
        foreach (var map in MapDatabase.Maps)
        {
            Assert.Equal(MapDatabase.CursedItems.Order(), map.Cursed.Select(spot => spot.Item).Order());
            Assert.True(map.Size is "small" or "medium" or "large", map.Id);
            Assert.NotEmpty(map.HidingSpots);
            Assert.NotEmpty(map.Tips);
            if (map.HidingCounts is { } counts)
            {
                Assert.Equal(4, counts.Count);
                Assert.Equal(map.HidingSpots.Count, counts[0]);
            }
        }
    }

    [Theory]
    [InlineData("uk")]
    [InlineData("ru")]
    public void TranslationsCoverEveryMapAndKeepTheItems(string language)
    {
        var maps = MapDatabase.For(CultureInfo.GetCultureInfo(language));
        foreach (var (english, translated) in MapDatabase.Maps.Zip(maps))
        {
            Assert.Equal(english.Id, translated.Id);
            Assert.Equal(english.Cursed.Select(spot => spot.Item), translated.Cursed.Select(spot => spot.Item));
            Assert.All(translated.Cursed.Zip(english.Cursed), pair => Assert.NotEqual(pair.Second.Place, pair.First.Place));
            Assert.NotEqual(english.Tips, translated.Tips);
            Assert.Equal(english.HidingSpots, translated.HidingSpots);
        }
    }

    [Fact]
    public void EveryMapHasItsPictures()
    {
        foreach (var map in MapDatabase.Maps)
        {
            Assert.Equal(map.HidingSpots.Count, map.HidingImages?.Count);
            Assert.NotNull(map.PlanImage);
            Assert.True(map.CursedImage is not null || map.Cursed.All(spot => spot.Image is not null), map.Id);
        }
        Assert.Equal("https://static.wikia.nocookie.net/phasmophobia/images/c/cd/Rooms_Tanglewood.png/revision/latest/scale-to-width-down/320",
            MapDatabase.ImageUrl("c/cd/Rooms_Tanglewood.png", 320));
    }

    [Fact]
    public void EnglishIsTheDefaultData() => Assert.Same(MapDatabase.Maps, MapDatabase.For(CultureInfo.GetCultureInfo("en-US")));

    [Fact]
    public void HidingRoomsGroupRepeatedRooms()
    {
        var tanglewood = MapDatabase.Maps.Single(map => map.Id == "tanglewood");
        Assert.Equal(("Foyer", 2), tanglewood.HidingRooms.First());
    }

    [Fact]
    public void PatchIsTheNewestPatchNoteWithItsVersion()
    {
        var patch = PhasmoPatches.Pick([
            new("Announcing - the Resonance update releases November 24th", "a", 300),
            new("Phasmophobia v0.20.0.0 - Resonance Patch Notes", "b", 200),
            new("Development Preview #22", "c", 100, ["patchnotes"]),
            new("Phasmophobia v0.20.0.0 - Compatibility Fix", "d", 250, ["patchnotes"])
        ]);
        Assert.NotNull(patch);
        Assert.Equal("d", patch.Url);
        Assert.Equal("0.20.0.0", patch.Version);
        Assert.Null(PhasmoPatches.VersionIn("Development Preview #22"));
    }

    [Fact]
    public void DataNeedsACheckAfterANewerPatchOrWithoutAVersion()
    {
        var checkedOn = new DateOnly(2026, 11, 29);
        var patch = new GamePatch("v0.20.0.0", "0.20.0.0", new DateTimeOffset(2026, 11, 26, 0, 0, 0, TimeSpan.Zero), "u");
        var newer = patch with { Version = "0.20.1.0", Date = new DateTimeOffset(2026, 12, 3, 0, 0, 0, TimeSpan.Zero) };
        Assert.False(DataCheckStatus.For(new("maps", checkedOn, "0.20.0.0"), patch).NeedsCheck);
        Assert.True(DataCheckStatus.For(new("maps", checkedOn, "0.20.0.0"), newer).NeedsCheck);
        Assert.True(DataCheckStatus.For(new("maps", checkedOn, null), patch).NeedsCheck);
        Assert.False(DataCheckStatus.For(new("maps", checkedOn, "0.20.0.0"), null).NeedsCheck);
    }
}
