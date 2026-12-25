using System.Globalization;
using HappyMix.Application.Phasmophobia;
using HappyMix.Bot.Services;

namespace HappyMix.Application.Tests.Players;

public sealed class PhasmoMapTests
{
    [Fact]
    public void EveryLayoutPutsItsThingsInRoomsOfThePlan()
    {
        Assert.Equal(13, MapDatabase.Maps.Select(map => map.Id).Distinct().Count());
        foreach (var map in MapDatabase.Maps)
        {
            var drawn = map.Plans.SelectMany(plan => plan.Rooms.Values).ToHashSet();
            Assert.Equal("full", map.Full.Id);
            Assert.NotEmpty(map.Tips);
            Assert.Subset(drawn, map.Unheated.ToHashSet());
            foreach (var layout in map.Layouts)
            {
                var rooms = layout.Open?.ToHashSet() ?? drawn;
                Assert.Subset(drawn, rooms);
                Assert.True(layout.RoomCount == rooms.Count, $"{map.Id} {layout.Id}: {rooms.Count} rooms");
                Assert.True(layout.Size is "small" or "medium" or "large", map.Id);
                Assert.Equal(MapDatabase.CursedItems, layout.Cursed.Select(spot => spot.Item));
                Assert.NotEmpty(layout.Exits);
                Assert.NotEmpty(layout.FuseBoxes);
                string[] named = [.. layout.Exits, .. layout.FuseBoxes.Select(spot => spot.Room), .. layout.Hiding, .. layout.Cursed.Select(spot => spot.Room), .. layout.NoGhost, .. layout.NoBone,
                    .. layout.Dim, .. layout.NoLight, .. layout.NoEvents];
                Assert.True(named.All(rooms.Contains), $"{map.Id} {layout.Id}: {string.Join(", ", named.Except(rooms))}");
            }
        }
    }

    [Fact]
    public void EveryPlanIsARectangleOfItsOwnRooms()
    {
        foreach (var (map, plan) in MapDatabase.Maps.SelectMany(map => map.Plans.Select(plan => (map, plan))))
        {
            Assert.Single(plan.Rows.Select(row => row.Length).Distinct());
            Assert.True(plan.Rooms.Keys.Order().SequenceEqual(string.Concat(plan.Rows).Where(cell => cell is not ('.' or '=')).Distinct().Select(cell => cell.ToString()).Order()), map.Id);
            // Each room is one piece, so its outline and its name aren't split.
            foreach (var (key, name) in plan.Rooms)
                Assert.True(Pieces(plan.Rows, key[0]) == 1 || name is "First Floor Left Corridor" or "First Floor Right Corridor" or "Second Floor Left Corridor" or "Second Floor Right Corridor", $"{map.Id}: {name}");
        }
    }

    private static int Pieces(IReadOnlyList<string> rows, char key)
    {
        var left = rows.SelectMany((row, y) => row.Select((cell, x) => (cell, x, y))).Where(item => item.cell == key).Select(item => (item.x, item.y)).ToHashSet();
        int pieces = 0;
        while (left.Count > 0)
        {
            pieces++;
            var next = new Queue<(int X, int Y)>([left.First()]);
            while (next.TryDequeue(out var cell))
                if (left.Remove(cell))
                    foreach (var beside in new[] { (cell.X + 1, cell.Y), (cell.X - 1, cell.Y), (cell.X, cell.Y + 1), (cell.X, cell.Y - 1) })
                        next.Enqueue(beside);
        }
        return pieces;
    }

    [Fact]
    public void FewerHidingSpotsAreOpenOnHarderContractsAndNeverMoreThanThereAre()
    {
        foreach (var (map, layout) in MapDatabase.Maps.SelectMany(map => map.Layouts.Select(layout => (map, layout))))
        {
            Assert.Equal(4, layout.HidingOpen.Count);
            Assert.Equal(3, layout.DoorsOpen.Count);
            Assert.All(layout.HidingOpen, players => Assert.Equal(3, players.Count));
            Assert.Equal(layout.Hiding.Count, layout.HidingOpen[0][0]);
            Assert.All(layout.HidingOpen, players => Assert.True(players[0] <= players[1] && players[1] <= players[2] && players[2] <= layout.Hiding.Count, map.Id));
            Assert.True(layout.HidingOpen[3][0] <= layout.HidingOpen[1][0], map.Id);
        }
    }

    [Theory]
    [InlineData("uk")]
    [InlineData("ru")]
    public void TranslationsCoverEveryMapAndKeepTheRooms(string language)
    {
        foreach (var (english, translated) in MapDatabase.Maps.Zip(MapDatabase.For(CultureInfo.GetCultureInfo(language))))
        {
            Assert.Equal(english.Id, translated.Id);
            Assert.Equal(english.Tips.Count, translated.Tips.Count);
            Assert.Empty(english.Tips.Intersect(translated.Tips));
            foreach (var (from, to) in english.Layouts.Zip(translated.Layouts))
            {
                Assert.Equal(from.Cursed.Select(spot => (spot.Item, spot.Room)), to.Cursed.Select(spot => (spot.Item, spot.Room)));
                Assert.All(from.Cursed.Zip(to.Cursed), pair => Assert.NotEqual(pair.First.Place, pair.Second.Place));
                Assert.All(from.FuseBoxes.Zip(to.FuseBoxes), pair => Assert.True(pair.First.Place is null ? pair.Second.Place is null : pair.First.Place != pair.Second.Place));
            }
        }
    }

    [Fact]
    public void EnglishIsTheDefaultData() => Assert.Same(MapDatabase.Maps, MapDatabase.For(CultureInfo.GetCultureInfo("en-US")));

    [Fact]
    public void AMapAndItsRestrictedVersionsHaveTheirOwnSizeAndLightLimit()
    {
        var prison = MapDatabase.Maps.Single(map => map.Id == "prison");
        Assert.Equal([("full", 8), ("first", 9), ("second", 9)], prison.Layouts.Select(layout => (layout.Id, layout.LightLimit)));
        Assert.DoesNotContain("Cafeteria", prison.Layouts[1].Open!);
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
