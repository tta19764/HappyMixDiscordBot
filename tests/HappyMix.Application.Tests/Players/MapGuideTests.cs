using HappyMix.Application.Abstractions.Utility;
using HappyMix.Application.Cs2;
using HappyMix.Application.Stats;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

public sealed class MapGuideTests
{
    [Fact]
    public void EveryMapHasAPictureAndDrawnSpots()
    {
        Assert.Equal(UtilityMaps.Known.Select(map => map.Id).Order(), MapGuides.List.Select(guide => guide.Id).Order());
        foreach (var guide in MapGuides.List)
        {
            Assert.True(guide.Picture.AsSpan(0, 4).SequenceEqual("RIFF"u8) && guide.Picture.AsSpan(8, 4).SequenceEqual("WEBP"u8), guide.Id);
            Assert.InRange(guide.Spots.Count(spot => spot.Area is not null), 14, 60);
            Assert.All(guide.Spots, spot => Assert.True(spot.Area is not null, $"{guide.Id}: {spot.Name}"));
            Assert.Equal(guide.Spots.Count, guide.Spots.Select(spot => spot.Name.ToUpperInvariant()).Distinct().Count());
            Assert.Equal(Enum.GetValues<MapZone>().Order(), guide.Spots.Select(spot => spot.Zone!.Value).Distinct().Order());
            Assert.All(guide.Spots, spot => Assert.All([spot.Name, spot.NameUk, spot.NameRu], name => Assert.Equal(name, UtilityMaps.CleanPosition(name))));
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
    [InlineData("train", "A Site, Ivy, Connector, Ladder Room, Pop Dog, Main, Heaven, B Site, Upper B, Lower B, Ladder, CT Spawn, T Spawn, Old Bombsite, Green Train")]
    [InlineData("overpass", "A Site, A Long, Bathrooms, Truck, Bank, Connector, Monster, Water, Short, B Site, Heaven, Pillar, Barrels, CT Spawn, Party, Fountain")]
    [InlineData("vertigo", "A Site, A Ramp, Sandbags, Headshot, Mid, Elevators, B Site, B Stairs, Generator, CT Spawn, T Spawn, Scaffolding")]
    public void NamesOfEarlierVersionsStillLeadToASpot(string map, string names)
    {
        foreach (string name in names.Split(", "))
            Assert.True(UtilityMaps.IsBuiltIn(map, UtilityMaps.CurrentName(map, name)), $"{map}: {name}");
    }

    /// <summary>What is chosen by pressing the picture there: the smallest spot around the point.</summary>
    [Theory]
    [InlineData("mirage", 0.80, 0.55, "T Ramp")]
    [InlineData("mirage", 0.69, 0.68, "A Ramp")]
    [InlineData("mirage", 0.90, 0.50, "Palace Alley")]
    [InlineData("mirage", 0.89, 0.33, "T Spawn")]
    [InlineData("mirage", 0.72, 0.80, "Palace")]
    [InlineData("nuke", 0.49, 0.15, "Control")]
    [InlineData("nuke", 0.44, 0.21, "Radio")]
    [InlineData("inferno", 0.49, 0.353, "Car")]
    [InlineData("inferno", 0.547, 0.383, "Sandbags")]
    [InlineData("train", 0.36, 0.73, "Lower B")]
    [InlineData("train", 0.36, 0.955, "Upper B")]
    [InlineData("ancient", 0.38, 0.59, "Elbow")]
    [InlineData("dust2", 0.82, 0.07, "Goose")]
    public void SpotsAreWherePlayersSayTheyAre(string map, double x, double y, string name) =>
        Assert.Equal(name, MapGuides.Find(map)!.Spots.Where(spot => spot.Area!.Contains(x, y)).MinBy(spot => spot.Area!.W * spot.Area.H)?.Name);

    [Fact]
    public void WhatTheServerChangedComesFirst()
    {
        UtilityPosition Of(params UtilityPosition[] saved) => UtilityMaps.Positions("mirage", saved).Single(position => position.Name == "Jungle");
        var game = Of();
        Assert.NotNull(game.Area);
        var changed = Of(new UtilityPosition("mirage", "Jungle", "Своя", Area: PositionArea.Rect(0.1, 0.1, 0.1, 0.1)));
        Assert.Equal(("Своя", game.NameRu, game.Zone, 0.1), (changed.NameUk, changed.NameRu, changed.Zone, changed.Area!.X));
    }

    [Fact]
    public void WhatTheGameKnowsIsNotSavedAgain()
    {
        var game = MapGuides.Find("mirage")!.Spots.Single(spot => spot.Name == "Jungle");
        var same = UtilityMaps.OnlyChanges(game with { NameRu = "Свое" });
        Assert.Equal((null, "Свое", null), (same.NameUk, same.NameRu, same.Area));
        var own = new UtilityPosition("mirage", "My corner", "Кут", Area: game.Area);
        Assert.Equal(own, UtilityMaps.OnlyChanges(own));
        // A spot of the server's own belongs to the part of the map it is drawn in.
        var inside = new UtilityPosition("mirage", "My corner", Area: PositionArea.Rect(game.Area!.CenterX - 0.005, game.Area.CenterY - 0.005, 0.01, 0.01));
        Assert.Equal(game.Zone, UtilityMaps.Positions("mirage", [inside]).Single(position => position.Name == "My corner").Zone);
    }

    [Fact]
    public async Task ShapesDrawnOnUploadedPicturesLeaveWithThemAndNamesStay()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<IUtilityStore>();
        await using (var context = await database.Services.GetRequiredService<IDbContextFactory<HappyMixDbContext>>().CreateDbContextAsync())
        {
            var migrator = context.GetService<IMigrator>();
            await migrator.MigrateAsync("20270115000100_AddPlaceLinks");
            await context.Database.ExecuteSqlRawAsync("INSERT INTO UtilityMapImages VALUES ('7', 'mirage', 'image/png', x'01', 1)");
            await store.SavePositionAsync(7, new UtilityPosition("mirage", "Corner", "Кут", Area: PositionArea.Rect(0.1, 0.1, 0.2, 0.2)), null, 3, CancellationToken.None);
            await migrator.MigrateAsync();
        }
        var row = (await store.PositionsAsync(7, CancellationToken.None)).Single();
        Assert.Equal(("Corner", "Кут", null), (row.Name, row.NameUk, row.Area));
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
