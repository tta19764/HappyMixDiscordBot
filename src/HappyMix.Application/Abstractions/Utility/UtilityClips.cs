using System.Globalization;
using System.Text.RegularExpressions;
using HappyMix.Application.Cs2;

namespace HappyMix.Application.Abstractions.Utility;

/// <summary>Where a utility video is hosted.</summary>
public enum ClipProvider { TikTok, Instagram }

/// <summary>The side a lineup is for.</summary>
public enum UtilitySide { T, CT }

/// <summary>The grenade a lineup throws. <see cref="Molotov"/> covers the CT incendiary too.</summary>
public enum UtilityKind { Smoke, Flash, Molotov, Grenade, Decoy }

/// <summary>
/// One CS2 utility video (a lineup) in a server's library. Scanned links start unsorted: only the map (from the channel
/// name) is known until someone sets the side, the grenade and where it lands. <see cref="VideoKey"/> identifies the
/// video at its provider (TikTok video id, or "vt:" plus the short code when it couldn't be resolved; Instagram code).
/// </summary>
public sealed record UtilityClip(Guid Id, ulong GuildId, ClipProvider Provider, string VideoKey, string Url, string Map,
    UtilitySide? Side, UtilityKind? Kind, string? Landing, string? ThrowFrom, ulong? ChannelId, ulong? MessageId,
    ulong AddedBy, DateTimeOffset AddedAt)
{
    public bool Sorted => Side is not null && Kind is not null && Landing is not null;

    /// <summary>The provider's own player for the video, or null when the video id isn't known.</summary>
    public string? EmbedUrl => Provider switch
    {
        ClipProvider.TikTok when VideoKey.All(char.IsAsciiDigit) => $"https://www.tiktok.com/player/v1/{VideoKey}?autoplay=0&music_info=0&description=0",
        ClipProvider.Instagram => $"https://www.instagram.com/reel/{VideoKey}/embed/",
        _ => null
    };
}

/// <summary>A server channel set as a map's utility channel: links posted there belong to that map.</summary>
public sealed record UtilityChannel(ulong ChannelId, string Map);

/// <summary>The parts players split a map into.</summary>
public enum MapZone { A, Mid, B, T, CT }

/// <summary>A point on a map picture, as parts of its width and height (0–1).</summary>
public readonly record struct MapPoint(double X, double Y);

/// <summary>
/// A shape on a map picture: a polygon of 3–64 points kept as parts of the picture's width and height, so it fits the
/// picture at any size. Saved as <see cref="Shape"/> text ("x,y x,y …" with dots), which reads the same in every
/// language. <see cref="X"/>–<see cref="H"/> is the box around it.
/// </summary>
public sealed record PositionArea(IReadOnlyList<MapPoint> Points)
{
    public const int MaxPoints = 64;

    public double X => Points.Min(point => point.X);
    public double Y => Points.Min(point => point.Y);
    public double W => Points.Max(point => point.X) - X;
    public double H => Points.Max(point => point.Y) - Y;

    /// <summary>The middle of the shape (the average of its points), for arrows.</summary>
    public double CenterX => Points.Average(point => point.X);
    public double CenterY => Points.Average(point => point.Y);

    /// <summary>The points as text: "x,y x,y …", invariant numbers with up to 4 decimals.</summary>
    public string Shape => string.Join(' ', Points.Select(point =>
        point.X.ToString("0.####", CultureInfo.InvariantCulture) + "," + point.Y.ToString("0.####", CultureInfo.InvariantCulture)));

    /// <summary>The points for an SVG polygon drawn in a 0–100 box.</summary>
    public string SvgPoints => string.Join(' ', Points.Select(point =>
        (point.X * 100).ToString("0.##", CultureInfo.InvariantCulture) + "," + (point.Y * 100).ToString("0.##", CultureInfo.InvariantCulture)));

    /// <summary>
    /// Reads <see cref="Shape"/> text. Points are kept inside the picture; null when there are fewer than 3 different
    /// points, more than <see cref="MaxPoints"/>, or the shape is too small to see.
    /// </summary>
    public static PositionArea? Parse(string? shape)
    {
        if (string.IsNullOrWhiteSpace(shape))
            return null;
        var points = new List<MapPoint>();
        foreach (string pair in shape.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            string[] parts = pair.Split(',');
            if (parts.Length != 2 || !double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out double x)
                || !double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out double y) || !double.IsFinite(x) || !double.IsFinite(y))
                return null;
            var point = new MapPoint(Math.Round(Math.Clamp(x, 0, 1), 4), Math.Round(Math.Clamp(y, 0, 1), 4));
            if (points.Count == 0 || points[^1] != point)
                points.Add(point);
        }
        if (points.Count > 1 && points[0] == points[^1])
            points.RemoveAt(points.Count - 1);
        if (points.Distinct().Count() < 3 || points.Count > MaxPoints)
            return null;
        var area = new PositionArea(points);
        return area.W < 0.005 || area.H < 0.005 ? null : area;
    }

    /// <summary>A rectangle (older areas were saved as one); null when the numbers make no rectangle.</summary>
    public static PositionArea? From(double? x, double? y, double? w, double? h)
    {
        if (x is not { } left || y is not { } top || w is not { } width || h is not { } height
            || !double.IsFinite(left + top + width + height) || width <= 0 || height <= 0)
            return null;
        return Rect(left, top, width, height);
    }

    /// <summary>A rectangle kept inside the picture, at least 1% wide and high.</summary>
    public static PositionArea Rect(double x, double y, double w, double h)
    {
        double left = Math.Round(Math.Clamp(x, 0, 0.99), 4), top = Math.Round(Math.Clamp(y, 0, 0.99), 4);
        double right = Math.Round(left + Math.Clamp(w, 0.01, 1 - left), 4), bottom = Math.Round(top + Math.Clamp(h, 0.01, 1 - top), 4);
        return new PositionArea([new(left, top), new(right, top), new(right, bottom), new(left, bottom)]);
    }

    /// <summary>Whether a point is inside the shape.</summary>
    public bool Contains(double x, double y)
    {
        bool inside = false;
        for (int i = 0, j = Points.Count - 1; i < Points.Count; j = i++)
            if ((Points[i].Y > y) != (Points[j].Y > y)
                && x < (Points[j].X - Points[i].X) * (y - Points[i].Y) / (Points[j].Y - Points[i].Y) + Points[i].X)
                inside = !inside;
        return inside;
    }
}

/// <summary>
/// A landing or throwing position on a map. <see cref="Name"/> is the English name and what lineups store; the
/// Ukrainian and Russian names are shown in those languages when set. <see cref="BuiltIn"/>: one of the common callouts
/// (it can still get names and an area). <see cref="Hidden"/>: a built-in callout the server removed.
/// <see cref="Zone"/>: the part of the map it is in, when known.
/// </summary>
public sealed record UtilityPosition(string Map, string Name, string? NameUk = null, string? NameRu = null, PositionArea? Area = null,
    bool BuiltIn = false, bool Hidden = false, MapZone? Zone = null)
{
    /// <summary>The name for a two-letter language code, falling back to the English one.</summary>
    public string DisplayName(string? language) => language switch
    {
        "uk" when !string.IsNullOrWhiteSpace(NameUk) => NameUk,
        "ru" when !string.IsNullOrWhiteSpace(NameRu) => NameRu,
        _ => Name
    };

    /// <summary>Whether <paramref name="text"/> is part of any of its names.</summary>
    public bool Matches(string text) => text.Length == 0 || Name.Contains(text, StringComparison.OrdinalIgnoreCase)
        || (NameUk?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false) || (NameRu?.Contains(text, StringComparison.OrdinalIgnoreCase) ?? false);
}

/// <summary>A map picture a server uploaded, for drawing and showing positions.</summary>
public sealed record UtilityMapImage(string Map, string ContentType, byte[] Data, DateTimeOffset UpdatedAt);

/// <summary>A server's utility videos and the position names it added.</summary>
public interface IUtilityStore
{
    Task<IReadOnlyList<UtilityClip>> ListAsync(ulong guildId, CancellationToken cancellationToken);

    /// <summary>Adds a video; false when the server already has it (same provider and video).</summary>
    Task<bool> AddAsync(UtilityClip clip, CancellationToken cancellationToken);

    /// <summary>Sets where a video belongs; false when it isn't in the server.</summary>
    Task<bool> UpdateAsync(ulong guildId, Guid id, string map, UtilitySide? side, UtilityKind? kind, string? landing, string? throwFrom,
        CancellationToken cancellationToken);

    Task<bool> RemoveAsync(ulong guildId, Guid id, CancellationToken cancellationToken);

    Task<IReadOnlyList<UtilityPosition>> PositionsAsync(ulong guildId, CancellationToken cancellationToken);

    /// <summary>Remembers a position name for a map (and shows it again if it was hidden); names differing only in case are the same.</summary>
    Task AddPositionAsync(ulong guildId, string map, string name, ulong userId, CancellationToken cancellationToken);

    /// <summary>
    /// Saves a position's names and area. With <paramref name="renamedFrom"/> the old name is replaced everywhere,
    /// lineups included; a renamed built-in callout is hidden under its old name.
    /// </summary>
    Task SavePositionAsync(ulong guildId, UtilityPosition position, string? renamedFrom, ulong userId, CancellationToken cancellationToken);

    /// <summary>Removes a position (a built-in callout is hidden instead). Lineups keep their landing name.</summary>
    Task RemovePositionAsync(ulong guildId, string map, string name, bool builtIn, ulong userId, CancellationToken cancellationToken);

    /// <summary>When each map's picture was last changed, by map.</summary>
    Task<IReadOnlyDictionary<string, DateTimeOffset>> MapImagesAsync(ulong guildId, CancellationToken cancellationToken);

    Task<UtilityMapImage?> MapImageAsync(ulong guildId, string map, CancellationToken cancellationToken);

    /// <summary>
    /// Saves a map picture; null data removes it. Where the game's own picture shows without one, going from one
    /// picture to the other clears the drawn shapes, because they only fit the picture they were drawn on.
    /// </summary>
    Task SetMapImageAsync(ulong guildId, string map, string? contentType, byte[]? data, CancellationToken cancellationToken);

    Task<IReadOnlyList<UtilityChannel>> ChannelsAsync(ulong guildId, CancellationToken cancellationToken);

    /// <summary>Replaces the server's map channels with <paramref name="channels"/> (one map per channel).</summary>
    Task SetChannelsAsync(ulong guildId, IReadOnlyCollection<UtilityChannel> channels, CancellationToken cancellationToken);
}

/// <summary>A TikTok or Instagram video link found in text. <see cref="NeedsResolving"/>: a TikTok vt./vm. link to resolve.</summary>
public sealed record ClipLink(ClipProvider Provider, string Key, string Url, bool NeedsResolving);

/// <summary>
/// Reads utility video links. Embed-fixer mirrors (kktiktok, ddinstagram, vxtiktok, …) count as the real sites, so the
/// same video posted through different mirrors is one video.
/// </summary>
public static partial class ClipLinks
{
    public static IEnumerable<ClipLink> FindAll(string? text) =>
        string.IsNullOrEmpty(text) ? [] : AnyLink().Matches(text).Select(match => Parse(match.Value)).OfType<ClipLink>();

    public static ClipLink? Parse(string? url)
    {
        if (string.IsNullOrWhiteSpace(url) || !Uri.TryCreate(url.Trim().TrimEnd('>', ')', '.', ','), UriKind.Absolute, out var uri)
            || uri.Scheme is not ("http" or "https"))
            return null;
        string host = uri.Host.ToLowerInvariant();
        string[] parts = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (TikTokHost().IsMatch(host))
        {
            if (host.StartsWith("vt.", StringComparison.Ordinal) || host.StartsWith("vm.", StringComparison.Ordinal))
                return parts.Length >= 1 && ShortCode().IsMatch(parts[0])
                    ? new ClipLink(ClipProvider.TikTok, "vt:" + parts[0], $"https://vt.tiktok.com/{parts[0]}/", true) : null;
            int video = Array.IndexOf(parts, "video");
            if (video > 0 && video + 1 < parts.Length && parts[video + 1].All(char.IsAsciiDigit) && parts[video + 1].Length > 5)
                return new ClipLink(ClipProvider.TikTok, parts[video + 1], $"https://www.tiktok.com/{parts[video - 1]}/video/{parts[video + 1]}", false);
            if (parts is ["t", var code, ..] && ShortCode().IsMatch(code))
                return new ClipLink(ClipProvider.TikTok, "vt:" + code, $"https://www.tiktok.com/t/{code}/", true);
            return null;
        }
        if (InstagramHost().IsMatch(host) && parts.Length >= 2 && parts[0] is "reel" or "reels" or "p" or "tv" && ShortCode().IsMatch(parts[1]))
            return new ClipLink(ClipProvider.Instagram, parts[1], $"https://www.instagram.com/reel/{parts[1]}/", false);
        return null;
    }

    [GeneratedRegex(@"https?://[^\s<>""]+", RegexOptions.IgnoreCase)]
    private static partial Regex AnyLink();

    [GeneratedRegex(@"^([a-z0-9-]+\.)?[a-z]{0,4}tiktok\.com$")]
    private static partial Regex TikTokHost();

    [GeneratedRegex(@"^([a-z0-9-]+\.)?[a-z]{0,4}instagram\.com$")]
    private static partial Regex InstagramHost();

    [GeneratedRegex(@"^[A-Za-z0-9_-]{4,40}$")]
    private static partial Regex ShortCode();
}

/// <summary>CS2 maps and their common callouts, used for map names and as the starting position list.</summary>
public static class UtilityMaps
{
    public sealed record MapInfo(string Id, string Name, IReadOnlyList<string> Callouts, params string[] Aliases);

    public static readonly IReadOnlyList<MapInfo> Known =
    [
        new("mirage", "Mirage", Callouts("mirage")), new("inferno", "Inferno", Callouts("inferno")),
        new("dust2", "Dust II", Callouts("dust2"), "dust", "d2"), new("nuke", "Nuke", Callouts("nuke")),
        new("ancient", "Ancient", Callouts("ancient")), new("anubis", "Anubis", Callouts("anubis")), new("cache", "Cache", Callouts("cache")),
        new("train", "Train", ["A Site", "Ivy", "Connector", "Ladder Room", "Pop Dog", "Main", "Heaven", "B Site", "Upper B", "Lower B", "Ladder",
            "CT Spawn", "T Spawn", "Old Bombsite", "Green Train"]),
        new("overpass", "Overpass", ["A Site", "A Long", "Bathrooms", "Truck", "Bank", "Connector", "Monster", "Water", "Short", "B Site",
            "Heaven", "Pillar", "Barrels", "CT Spawn", "Party", "Fountain"]),
        new("vertigo", "Vertigo", ["A Site", "A Ramp", "Sandbags", "Headshot", "Mid", "Elevators", "B Site", "B Stairs", "Generator", "CT Spawn",
            "T Spawn", "Scaffolding"])
    ];

    private static string[] Callouts(string map) => [.. MapGuides.Find(map)!.Spots.Select(spot => spot.Name)];

    /// <summary>The known map a channel name is about ("mirage-utility" is Mirage); null when it isn't one.</summary>
    public static MapInfo? FromChannel(string channelName)
    {
        string name = new(channelName.ToLowerInvariant().Where(char.IsAsciiLetterOrDigit).ToArray());
        return Known.FirstOrDefault(map => name.Contains(map.Id, StringComparison.Ordinal))
            ?? Known.FirstOrDefault(map => map.Aliases.Any(alias => name.StartsWith(alias, StringComparison.Ordinal)));
    }

    /// <summary>A map id from a known map or a free name: lowercase letters and digits.</summary>
    public static string IdFor(string name) =>
        Known.FirstOrDefault(map => map.Id.Equals(name, StringComparison.OrdinalIgnoreCase) || map.Name.Equals(name, StringComparison.OrdinalIgnoreCase))?.Id
        ?? FromChannel(name)?.Id ?? new string(name.ToLowerInvariant().Where(char.IsAsciiLetterOrDigit).ToArray());

    public static string NameOf(string id) => Known.FirstOrDefault(map => map.Id == id)?.Name
        ?? (id.Length == 0 ? id : char.ToUpper(id[0], CultureInfo.InvariantCulture) + id[1..]);

    /// <summary>A position name tidied up: trimmed, single spaces, at most 40 characters; null when empty.</summary>
    public static string? CleanPosition(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
            return null;
        string clean = string.Join(' ', name.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return clean.Length > 40 ? clean[..40].TrimEnd() : clean;
    }

    /// <summary>Built-in callouts for the map plus the server's own names, without hidden ones, alphabetical.</summary>
    public static IReadOnlyList<string> PositionsFor(string map, IEnumerable<UtilityPosition> saved) =>
        Positions(map, saved).Select(position => position.Name).ToArray();

    /// <summary>
    /// The map's positions: built-in callouts and the server's own, alphabetical; hidden callouts are left out. What the
    /// server didn't change comes from the game's guide: names, zones, and shapes unless the server shows a picture of
    /// its own, where they wouldn't fit.
    /// </summary>
    public static IReadOnlyList<UtilityPosition> Positions(string map, IEnumerable<UtilityPosition> saved, bool ownPicture = false)
    {
        var guide = MapGuides.Find(map);
        var builtIn = (guide?.Spots.Select(spot => ownPicture ? spot with { Area = null } : spot)
                ?? Known.FirstOrDefault(known => known.Id == map)?.Callouts.Select(name => new UtilityPosition(map, name, BuiltIn: true)) ?? [])
            .ToDictionary(spot => spot.Name, StringComparer.OrdinalIgnoreCase);
        var own = saved.Where(position => position.Map == map).GroupBy(position => position.Name, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.First(), StringComparer.OrdinalIgnoreCase);
        return builtIn.Values.Select(spot => own.TryGetValue(spot.Name, out var row)
                ? row with { BuiltIn = true, NameUk = row.NameUk ?? spot.NameUk, NameRu = row.NameRu ?? spot.NameRu, Area = row.Area ?? spot.Area, Zone = spot.Zone } : spot)
            .Concat(own.Values.Where(row => !builtIn.ContainsKey(row.Name)).Select(row => ownPicture ? row : row with { Zone = ZoneAt(guide, row.Area) }))
            .Where(position => !position.Hidden)
            .OrderBy(position => position.Name, StringComparer.OrdinalIgnoreCase).ToArray();
    }

    /// <summary>The zone of the spots around a shape of the server's own.</summary>
    private static MapZone? ZoneAt(MapGuide? guide, PositionArea? area) => area is null ? null
        : guide?.Spots.Where(spot => spot.Area!.Contains(area.CenterX, area.CenterY)).MinBy(spot => spot.Area!.W * spot.Area.H)?.Zone;

    /// <summary>
    /// What to save of a position: names and a shape that are the game's own are left out, so a better guide in a later
    /// version still reaches the server.
    /// </summary>
    public static UtilityPosition OnlyChanges(UtilityPosition position, bool ownPicture) =>
        MapGuides.Find(position.Map)?.Spots.FirstOrDefault(spot => spot.Name.Equals(position.Name, StringComparison.OrdinalIgnoreCase)) is not { } known ? position
        : position with
        {
            NameUk = position.NameUk == known.NameUk ? null : position.NameUk,
            NameRu = position.NameRu == known.NameRu ? null : position.NameRu,
            Area = !ownPicture && position.Area?.Shape == known.Area!.Shape ? null : position.Area
        };

    /// <summary>Names a position had in earlier versions; lineups may still be saved with them.</summary>
    public static IEnumerable<string> OldNames(string map, string name) =>
        MapGuides.Find(map)?.Old.Where(pair => pair.Value.Equals(name, StringComparison.OrdinalIgnoreCase)).Select(pair => pair.Key) ?? [];

    /// <summary>The name used now for one from an earlier version; any other stays as it is.</summary>
    public static string CurrentName(string map, string name) => MapGuides.Find(map)?.Old.GetValueOrDefault(name) ?? name;

    /// <summary>Whether <paramref name="name"/> is one of the map's built-in callouts.</summary>
    public static bool IsBuiltIn(string map, string name) =>
        Known.FirstOrDefault(known => known.Id == map)?.Callouts.Contains(name, StringComparer.OrdinalIgnoreCase) == true;
}
