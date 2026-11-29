using System.Text.Json;

namespace HappyMix.Application.Phasmophobia;

/// <summary>
/// Where one cursed possession spawns on a map. <see cref="Item"/> is the item id (mirror, musicbox, ouija, …);
/// <see cref="Image"/> is the wiki picture of the spot (see <see cref="MapDatabase.ImageUrl"/>), when there is one.
/// </summary>
public sealed record CursedSpot(string Item, string Place, string? Image = null);

/// <summary>
/// A Phasmophobia map. <see cref="HidingSpots"/> lists the room of each official hiding spot (a room appears once per
/// spot); <see cref="HidingCounts"/> is how many are open on Amateur, Intermediate, Professional and Nightmare (none on
/// Insanity), or null when unknown. <see cref="FuseBox"/> is null until its places are added.
/// Images are wiki picture paths, shown as they are without being checked: <see cref="HidingImages"/> one per hiding spot
/// (same order), <see cref="CursedImage"/> one picture of all cursed possessions when the wiki has no picture per item,
/// <see cref="PlanImage"/> the wiki's room plan of the map.
/// </summary>
public sealed record PhasmoMap(string Id, string Name, string Size, int Floors, int Rooms, IReadOnlyList<string> HidingSpots,
    IReadOnlyList<int>? HidingCounts, IReadOnlyList<CursedSpot> Cursed, string? FuseBox, IReadOnlyList<string> Tips, string Source,
    IReadOnlyList<string?>? HidingImages = null, string? CursedImage = null, string? PlanImage = null)
{
    /// <summary>Each hiding spot's room and picture, for the spots that have one.</summary>
    public IEnumerable<(string Room, string Image)> HidingPictures => HidingImages is null ? []
        : HidingSpots.Zip(HidingImages).Where(pair => pair.Second is not null).Select(pair => (pair.First, pair.Second!));

    /// <summary>The hiding spots grouped by room, in the order rooms first appear: ("Garage", 2).</summary>
    public IEnumerable<(string Room, int Count)> HidingRooms =>
        HidingSpots.GroupBy(room => room, StringComparer.Ordinal).Select(group => (group.Key, group.Count()));
}

/// <summary>The text of one map in another language: cursed places in the English order, and tips.</summary>
internal sealed record MapText(string Id, IReadOnlyList<string>? Cursed, IReadOnlyList<string>? Tips, string? FuseBox);

/// <summary>
/// The maps, read once from the embedded maps.en.json; maps.uk.json and maps.ru.json carry translated places and tips.
/// Room names stay as the wiki writes them.
/// </summary>
public static class MapDatabase
{
    /// <summary>
    /// A wiki picture's address, resized on the wiki's image server to <paramref name="width"/> pixels wide
    /// (<paramref name="width"/> 0 keeps the full size).
    /// </summary>
    public static string ImageUrl(string path, int width = 0) =>
        "https://static.wikia.nocookie.net/phasmophobia/images/" + path + "/revision/latest"
        + (width > 0 ? "/scale-to-width-down/" + width.ToString(System.Globalization.CultureInfo.InvariantCulture) : "");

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

    internal static PhasmoMap Overlay(PhasmoMap map, MapText text) => map with
    {
        Cursed = map.Cursed.Select((spot, index) => text.Cursed is { } places && index < places.Count ? spot with { Place = places[index] } : spot).ToArray(),
        Tips = text.Tips is { Count: > 0 } tips ? tips : map.Tips,
        FuseBox = map.FuseBox is null ? null : text.FuseBox ?? map.FuseBox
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
    public static readonly GameDataCheck Ghosts = new("ghosts", new DateOnly(2026, 11, 28), null);
    public static readonly GameDataCheck Maps = new("maps", new DateOnly(2026, 11, 29), null);
    public static readonly IReadOnlyList<GameDataCheck> All = [Ghosts, Maps];
}
