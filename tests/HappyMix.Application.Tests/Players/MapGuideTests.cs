using HappyMix.Application.Abstractions.Utility;
using HappyMix.Application.Cs2;
using HappyMix.Application.Stats;
using HappyMix.Application.Tests.Persistence;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

public sealed class MapGuideTests
{
    [Fact]
    public void EveryMapPlayedNowHasAPictureAndDrawnSpots()
    {
        Assert.Equal(Faceit.StartPool.Select(map => map.Id).Order(), MapGuides.List.Select(guide => guide.Id).Order());
        foreach (var guide in MapGuides.List)
        {
            Assert.True(guide.Picture.AsSpan(0, 4).SequenceEqual("RIFF"u8) && guide.Picture.AsSpan(8, 4).SequenceEqual("WEBP"u8), guide.Id);
            Assert.InRange(guide.Spots.Count, 25, 60);
            Assert.Equal(guide.Spots.Count, guide.Spots.Select(spot => spot.Name.ToUpperInvariant()).Distinct().Count());
            Assert.Equal(Enum.GetValues<MapZone>().Order(), guide.Spots.Select(spot => spot.Zone!.Value).Distinct().Order());
            Assert.All(guide.Spots, spot =>
            {
                Assert.NotNull(spot.Area);
                Assert.All([spot.Name, spot.NameUk, spot.NameRu], name => Assert.Equal(name, UtilityMaps.CleanPosition(name)));
            });
            // Two spots with one name in a list couldn't be told apart.
            Assert.Equal(guide.Spots.Count, guide.Spots.Select(spot => spot.NameUk).Distinct().Count());
            Assert.Equal(guide.Spots.Count, guide.Spots.Select(spot => spot.NameRu).Distinct().Count());
        }
    }

    /// <summary>Lineups are saved with these names.</summary>
    [Theory]
    [InlineData("mirage", "A Site, A Ramp, Palace, Tetris, Sandwich, Stairs, Jungle, Connector, Window, CT Spawn, Ticket Booth, Firebox, Triple, Mid, Top Mid, Short, Catwalk, Underpass, B Apartments, B Site, Bench, Van, Market, Kitchen, B Short")]
    [InlineData("inferno", "A Site, Pit, Graveyard, Library, Arch, Long, Short, Apartments, Balcony, Mid, Second Mid, Boiler, Banana, Car, Logs, B Site, Coffins, New Box, Dark, Construction, Fountain, CT Spawn")]
    [InlineData("dust2", "A Site, Goose, A Long, Long Doors, Blue, Pit, A Short, Catwalk, Mid, Xbox, Mid Doors, CT Spawn, B Site, B Tunnels, Upper Tunnels, B Doors, B Window, Car, Default")]
    [InlineData("nuke", "A Site, Hut, Squeaky, Heaven, Hell, Main, Mini, Lobby, Outside, Secret, Garage, Silo, Ramp, B Site, Vents, Decon, Toxic, CT Spawn, T Spawn")]
    [InlineData("ancient", "A Site, A Main, Donut, Temple, Elbow, Mid, Cave, Red Room, B Site, B Main, B Ramp, Lane, CT Spawn, House, Water")]
    [InlineData("anubis", "A Site, A Main, Heaven, Connector, Mid, Canal, Bridge, Water, B Site, B Main, Palace, Ruins, CT Spawn, Street")]
    public void NamesOfEarlierVersionsStillLeadToASpot(string map, string names)
    {
        foreach (string name in names.Split(", "))
            Assert.True(UtilityMaps.IsBuiltIn(map, UtilityMaps.CurrentName(map, name)), $"{map}: {name}");
    }

    [Fact]
    public void ShapesOfTheGameOnlyShowOnItsOwnPicture()
    {
        UtilityPosition Of(bool own, params UtilityPosition[] saved) => UtilityMaps.Positions("mirage", saved, own).Single(position => position.Name == "Jungle");
        var game = Of(false);
        Assert.NotNull(game.Area);
        Assert.Null(Of(true).Area);
        Assert.Equal((game.NameUk, game.Zone), (Of(true).NameUk, Of(true).Zone));
        var drawn = new UtilityPosition("mirage", "Jungle", "Своя", Area: PositionArea.Rect(0.1, 0.1, 0.1, 0.1));
        Assert.Equal(("Своя", game.NameRu, 0.1), (Of(false, drawn).NameUk, Of(false, drawn).NameRu, Of(false, drawn).Area!.X));
    }

    [Fact]
    public void WhatTheGameKnowsIsNotSavedAgain()
    {
        var game = MapGuides.Find("mirage")!.Spots.Single(spot => spot.Name == "Jungle");
        var same = UtilityMaps.OnlyChanges(game with { NameRu = "Свое" }, ownPicture: false);
        Assert.Equal((null, "Свое", null), (same.NameUk, same.NameRu, same.Area));
        Assert.NotNull(UtilityMaps.OnlyChanges(game, ownPicture: true).Area);
        var own = new UtilityPosition("mirage", "My corner", "Кут", Area: game.Area);
        Assert.Equal(own, UtilityMaps.OnlyChanges(own, ownPicture: false));
        // A spot of the server's own belongs to the part of the map it is drawn in.
        var inside = new UtilityPosition("mirage", "My corner", Area: PositionArea.Rect(game.Area!.CenterX - 0.005, game.Area.CenterY - 0.005, 0.01, 0.01));
        Assert.Equal(game.Zone, UtilityMaps.Positions("mirage", [inside]).Single(position => position.Name == "My corner").Zone);
    }

    [Fact]
    public async Task ShapesLeaveWithThePictureTheyWereDrawnOn()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IUtilityStore>();
        async Task<(PositionArea? Area, string? Uk)> SavedAsync(string map)
        {
            var row = (await store.PositionsAsync(7, CancellationToken.None)).Single(position => position.Map == map);
            return (row.Area, row.NameUk);
        }
        Task DrawAsync(string map) => store.SavePositionAsync(7, new UtilityPosition(map, "Corner", "Кут", Area: PositionArea.Rect(0.1, 0.1, 0.2, 0.2)), null, 3, CancellationToken.None);
        Task PictureAsync(string map, bool there) => store.SetMapImageAsync(7, map, there ? "image/png" : null, there ? [1] : null, CancellationToken.None);
        await DrawAsync("mirage");
        await PictureAsync("mirage", true);
        Assert.Equal((null, "Кут"), await SavedAsync("mirage"));
        await DrawAsync("mirage");
        // A better picture of the same view keeps them.
        await PictureAsync("mirage", true);
        Assert.NotNull((await SavedAsync("mirage")).Area);
        await PictureAsync("mirage", false);
        Assert.Null((await SavedAsync("mirage")).Area);
        // Train has no picture in the game's guide, so the next one the server adds is a replacement.
        await store.RemovePositionAsync(7, "mirage", "Corner", builtIn: false, 3, CancellationToken.None);
        await PictureAsync("train", true);
        await DrawAsync("train");
        await PictureAsync("train", false);
        Assert.NotNull((await SavedAsync("train")).Area);
    }

    [Fact]
    public async Task RenamingASpotAlsoReachesLineupsWithItsEarlierName()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IUtilityStore>();
        await store.AddAsync(new UtilityClip(Guid.NewGuid(), 7, ClipProvider.TikTok, "1", "u", "mirage", UtilitySide.T, UtilityKind.Smoke, "Kitchen", "B Short", null, null, 3,
            DateTimeOffset.UnixEpoch), CancellationToken.None);
        await store.SavePositionAsync(7, new UtilityPosition("mirage", "Shop"), "Market", 3, CancellationToken.None);
        var clip = (await store.ListAsync(7, CancellationToken.None)).Single();
        Assert.Equal(("Shop", "B Short"), (clip.Landing, clip.ThrowFrom));
    }
}
