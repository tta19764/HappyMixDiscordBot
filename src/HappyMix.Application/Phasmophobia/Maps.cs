using System.Text.Json;

namespace HappyMix.Application.Phasmophobia;

/// <summary>
/// Where one cursed possession spawns on a map. <see cref="Item"/> is the item id (mirror, musicbox, ouija, …),
/// <see cref="Room"/> a room of the plan and <see cref="Place"/> the exact spot in words.
/// </summary>
public sealed record CursedSpot(string Item, string Room, string Place);

/// <summary>A room the fuse box can be in; <see cref="Place"/> says where in the room when that helps.</summary>
public sealed record FuseBoxSpot(string Room, string? Place = null);

/// <summary>
/// Our own simple drawing of a floor: <see cref="Rows"/> is a grid of cells where each letter is a room of
/// <see cref="Rooms"/>, '=' is stairs and '.' is nothing. It shows which rooms are next to each other, not their exact
/// size. <see cref="Level"/> 0 is the basement; <see cref="Area"/> names a separate building ("cabin").
/// </summary>
public sealed record PlanFloor(int Level, IReadOnlyList<string> Rows, IReadOnlyDictionary<string, string> Rooms, string? Area = null);

/// <summary>
/// One way to play a map: the whole of it ("full") or a Restricted version, where only the rooms in <see cref="Open"/>
/// can be entered (null = all). <see cref="Hiding"/> has the room of each official hiding spot, so a room appears once
/// per spot. <see cref="HidingOpen"/> is how many are open on Amateur, Intermediate, Professional and Nightmare or
/// Insanity, each for one or two, three and four players; <see cref="DoorsOpen"/> how many doors start open on
/// Intermediate, Professional and Nightmare or Insanity (none on Amateur).
/// </summary>
/// <param name="NoGhost">Rooms that are never the ghost's favourite room.</param>
/// <param name="NoBone">Rooms where the bone never is.</param>
/// <param name="Dim">Rooms that still drain sanity, at 80%, with all lights on.</param>
/// <param name="NoLight">Rooms without a light that stops the sanity drain.</param>
/// <param name="NoEvents">Rooms where the ghost can't start an event on a player.</param>
public sealed record MapLayout(string Id, string Size, int Floors, int RoomCount, IReadOnlyList<string>? Open, IReadOnlyList<string> Exits, IReadOnlyList<FuseBoxSpot> FuseBoxes, int Cameras,
    IReadOnlyList<string> Hiding, IReadOnlyList<IReadOnlyList<int>> HidingOpen, IReadOnlyList<int> DoorsOpen, IReadOnlyList<CursedSpot> Cursed, IReadOnlyList<string> NoGhost, IReadOnlyList<string> NoBone,
    IReadOnlyList<string> Dim, IReadOnlyList<string> NoLight, IReadOnlyList<string> NoEvents)
{
    /// <summary>How many lights can be on before the fuse box trips.</summary>
    public int LightLimit => Size switch { "small" => 9, "medium" => 8, _ => 7 };
}

/// <summary>
/// A Phasmophobia map with its plans and the ways to play it; the first of <see cref="Layouts"/> is the whole map.
/// </summary>
/// <param name="UnlockLevel">The player level that opens the map; 0 = open from the start.</param>
/// <param name="Unheated">Rooms the fuse box doesn't warm.</param>
public sealed record PhasmoMap(string Id, string Name, int UnlockLevel, string Source, IReadOnlyList<string> Tips, IReadOnlyList<string> Unheated, IReadOnlyList<PlanFloor> Plans, IReadOnlyList<MapLayout> Layouts)
{
    /// <summary>The whole map.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public MapLayout Full => Layouts[0];
}

/// <summary>The text of one way to play a map in another language: cursed and fuse box places in the English order.</summary>
internal sealed record LayoutText(string Id, IReadOnlyList<string> Cursed, IReadOnlyList<string?> FuseBoxes);

/// <summary>The text of one map in another language.</summary>
internal sealed record MapText(string Id, IReadOnlyList<string> Tips, IReadOnlyList<LayoutText> Layouts);

/// <summary>
/// The maps, read once from the embedded maps.en.json; maps.uk.json and maps.ru.json carry translated places and tips.
/// Room names stay as the game and its wiki write them in English.
/// </summary>
public static class MapDatabase
{
    /// <summary>Cursed possession ids in the order the page lists them.</summary>
    public static readonly IReadOnlyList<string> CursedItems = ["mirror", "musicbox", "ouija", "circle", "tarot", "voodoo", "monkeypaw"];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { AllowTrailingCommas = true };

    private static readonly Lazy<IReadOnlyList<PhasmoMap>> Default = new(() =>
        Read<PhasmoMap>("maps.en.json") ?? throw new InvalidOperationException("maps.en.json isn't embedded."));
    private static readonly Dictionary<string, Lazy<IReadOnlyList<PhasmoMap>>> Translated = GhostDatabase.Languages.ToDictionary(language => language,
        language => new Lazy<IReadOnlyList<PhasmoMap>>(() => language == GhostDatabase.Languages[0] ? Default.Value : Translate(Read<MapText>($"maps.{language}.json") ?? [])));

    /// <summary>Every map in English, smallest first (the wiki's order).</summary>
    public static IReadOnlyList<PhasmoMap> Maps => Default.Value;

    /// <summary>Every map with its places and tips in the culture's language when there is one.</summary>
    public static IReadOnlyList<PhasmoMap> For(System.Globalization.CultureInfo culture) =>
        Translated.TryGetValue(culture.TwoLetterISOLanguageName, out var maps) ? maps.Value : Default.Value;

    private static T[]? Read<T>(string file)
    {
        using var stream = typeof(MapDatabase).Assembly.GetManifestResourceStream("HappyMix.Phasmophobia." + file);
        return stream is null ? null : JsonSerializer.Deserialize<T[]>(stream, Json) ?? [];
    }

    private static PhasmoMap[] Translate(IReadOnlyList<MapText> texts)
    {
        var byId = texts.ToDictionary(text => text.Id);
        return Default.Value.Select(map => byId.TryGetValue(map.Id, out var text) ? Overlay(map, text) : map).ToArray();
    }

    private static PhasmoMap Overlay(PhasmoMap map, MapText text) => map with
    {
        Tips = text.Tips is { Count: > 0 } tips ? tips : map.Tips,
        Layouts = map.Layouts.Select(layout => text.Layouts.FirstOrDefault(item => item.Id == layout.Id) is { } own ? Overlay(layout, own) : layout).ToArray()
    };

    private static MapLayout Overlay(MapLayout layout, LayoutText text) => layout with
    {
        Cursed = layout.Cursed.Select((spot, index) => index < text.Cursed.Count ? spot with { Place = text.Cursed[index] } : spot).ToArray(),
        FuseBoxes = layout.FuseBoxes.Select((spot, index) => index < text.FuseBoxes.Count ? spot with { Place = text.FuseBoxes[index] ?? spot.Place } : spot).ToArray()
    };
}

/// <summary>When a set of built-in game data was last checked against the wiki, and for which game version if known.</summary>
public sealed record GameDataCheck(string Id, DateOnly CheckedOn, string? GameVersion);

/// <summary>
/// The Phasmophobia data built into the app. Update a date (and version) here after re-checking the data against the
/// wiki for a new patch; the admin card warns while a patch is newer than the check or the version is unknown.
/// </summary>
public static class PhasmoDataChecks
{
    public static readonly GameDataCheck Ghosts = new("ghosts", new DateOnly(2026, 12, 25), "0.21.1.0");
    public static readonly GameDataCheck Maps = new("maps", new DateOnly(2026, 12, 25), "0.21.1.0");
    public static readonly IReadOnlyList<GameDataCheck> All = [Ghosts, Maps];
}
