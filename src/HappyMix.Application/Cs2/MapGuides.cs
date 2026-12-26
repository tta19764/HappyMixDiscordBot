using System.Security.Cryptography;
using System.Text.Json;
using HappyMix.Application.Abstractions.Utility;

namespace HappyMix.Application.Cs2;

/// <summary>
/// A map we know well: the game's own radar cut to the map (<see cref="Picture"/>, WebP) and its spots with the names
/// players really say in each language and their shapes on that picture. <see cref="Old"/> leads from names used
/// before to the ones used now, for lineups saved with them. A few spots have a name but no shape yet.
/// </summary>
public sealed record MapGuide(string Id, IReadOnlyDictionary<string, string> Old, IReadOnlyList<UtilityPosition> Spots, byte[] Picture, string Version);

/// <summary>All maps with lineups, read once from maps.json and the pictures beside it.</summary>
public static class MapGuides
{
    private static readonly Lazy<Dictionary<string, MapGuide>> All = new(Read);

    public static IReadOnlyCollection<MapGuide> List => All.Value.Values;

    public static MapGuide? Find(string map) => All.Value.GetValueOrDefault(map);

    private static Dictionary<string, MapGuide> Read()
    {
        using var stream = Open("maps.json");
        return JsonSerializer.Deserialize<SavedMap[]>(stream, JsonSerializerOptions.Web)!.ToDictionary(map => map.Id, map =>
        {
            using var picture = new MemoryStream();
            using (var file = Open(map.Id + ".webp"))
                file.CopyTo(picture);
            byte[] data = picture.ToArray();
            return new MapGuide(map.Id, new Dictionary<string, string>(map.Old, StringComparer.OrdinalIgnoreCase),
                [.. map.Spots.Select(spot => new UtilityPosition(map.Id, spot.Name, spot.Uk, spot.Ru, PositionArea.Parse(spot.Shape), BuiltIn: true,
                    Zone: Enum.Parse<MapZone>(spot.Zone, ignoreCase: true)))],
                data, Convert.ToHexStringLower(SHA256.HashData(data).AsSpan(0, 4)));
        });
    }

    private static Stream Open(string file) => typeof(MapGuides).Assembly.GetManifestResourceStream("HappyMix.Cs2." + file)
        ?? throw new InvalidOperationException($"{file} isn't in the program.");

    private sealed record SavedMap(string Id, Dictionary<string, string> Old, SavedSpot[] Spots);
    private sealed record SavedSpot(string Name, string Uk, string Ru, string Zone, string? Shape);
}
