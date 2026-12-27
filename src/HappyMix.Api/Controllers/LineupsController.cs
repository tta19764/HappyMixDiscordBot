using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Text.Json.Serialization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Abstractions.Utility;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Cs2;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <summary>A point as parts of the picture's width and height, from 0 to 1.</summary>
public sealed record ShapePoint(double X, double Y);

/// <param name="Name">What lineups keep: the English name.</param>
/// <param name="Label">The name in the reader's language.</param>
/// <param name="Shape">Its corners as parts of the picture's width and height; empty when nobody drew it yet.</param>
/// <param name="BuiltIn">One of the game's common callouts, which can be hidden but not removed.</param>
/// <param name="Zone">The part of the map it is in; null when nobody knows.</param>
public sealed record LineupPosition(string Name, string Label, string? NameUk, string? NameRu, IReadOnlyList<ShapePoint> Shape, bool BuiltIn, MapZone? Zone);

/// <param name="InPool">Played in Premier and on FACEIT now.</param>
/// <param name="ImageUrl">The map from above; null for a map only this server has.</param>
/// <param name="Hidden">The common callouts this server hid. Saving one by its name shows it again.</param>
public sealed record LineupMap(string Id, string Name, bool InPool, string? ImageUrl, IReadOnlyList<LineupPosition> Positions,
    IReadOnlyList<LineupPosition> Hidden);

/// <summary>One lineup of a video, or a video nobody sorted yet.</summary>
/// <param name="VideoId">The same for all lineups one video shows.</param>
/// <param name="Side">Empty, like the grenade and the landing, while nobody sorted the video.</param>
/// <param name="EmbedUrl">The site's own player; null when the video can only be opened there.</param>
/// <param name="MessageUrl">The Discord message it was found in.</param>
/// <param name="StartsAt">The second of the video this lineup begins at; null while nobody marked it.</param>
public sealed record Lineup(Guid Id, Guid VideoId, string Map, UtilitySide? Side, UtilityKind? Kind, string? Landing, string? ThrowFrom, ClipProvider Provider, string Url, string? EmbedUrl,
    string? MessageUrl, ulong AddedBy, DateTimeOffset AddedAt, bool CanEdit, bool CanRemove, int? StartsAt);

public sealed record LineupsPage(IReadOnlyList<LineupMap> Maps, IReadOnlyList<Lineup> Lineups);

public sealed class LineupInput
{
    /// <summary>The video's link; only read when adding. A video that is here already gets one more lineup.</summary>
    [StringLength(500)] public string? Url { get; init; }
    /// <summary>When adding without a link: a lineup whose video shows this one too.</summary>
    public Guid? With { get; init; }
    [Required, StringLength(40)] public string Map { get; init; } = "";
    [Required] public UtilitySide? Side { get; init; }
    [Required] public UtilityKind? Kind { get; init; }
    [Required, StringLength(40)] public string Landing { get; init; } = "";
    [StringLength(40)] public string? ThrowFrom { get; init; }

    /// <summary>The second of the video it begins at. Null takes it away; left out, it stays as it was.</summary>
    [Range(0, 3600)]
    public int? StartsAt { get; init { field = value; StartGiven = true; } }

    [JsonIgnore] internal bool StartGiven { get; private init; }
}

public sealed class PositionInput
{
    /// <summary>The name it had before; empty for a new one.</summary>
    [StringLength(40)] public string? Original { get; init; }
    [Required, StringLength(40)] public string Name { get; init; } = "";
    [StringLength(40)] public string? NameUk { get; init; }
    [StringLength(40)] public string? NameRu { get; init; }
    [Required, MaxLength(PositionArea.MaxPoints)] public IReadOnlyList<ShapePoint> Shape { get; init; } = [];
}

/// <summary>The channel of a map, or null.</summary>
public sealed record MapChannel(string Map, ulong? ChannelId);

/// <param name="Guessed">Nothing is saved yet: the channels are guessed from their names.</param>
public sealed record LineupChannelsPage(IReadOnlyList<MapChannel> Maps, bool Guessed, IReadOnlyList<TextChannel> Channels, UtilityScanReport? Scan);

public sealed class LineupChannelsInput
{
    [Required, MaxLength(60)] public IReadOnlyList<MapChannel> Maps { get; init; } = [];
}

/// <summary>Counter-Strike 2 lineups: videos of grenades by map and spot, and the spots themselves.</summary>
[Route("api/v1/servers/{guildId}/games/cs2/lineups")]
[ServerMember]
public sealed class LineupsController(IUtilityStore store, IUtilityLibrary library, IDashboardDiscord discord) : ApiController
{
    private static readonly ErrorDescriptor NoMap = new("Lineups.Map", "App_Ln_NoMap");
    private static readonly ErrorDescriptor NotYours = new("Lineups.NotYours", "App_Ln_NotYours");

    [HttpGet(Name = "getLineups")]
    public async Task<ActionResult<LineupsPage>> Get(ulong guildId, CancellationToken cancellationToken)
    {
        string language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        var clips = await store.ListAsync(guildId, cancellationToken);
        var saved = await store.PositionsAsync(guildId, cancellationToken);
        var maps = MapIds(clips.Select(clip => clip.Map).Concat((await library.ChannelsAsync(guildId, cancellationToken)).Values));
        var positions = maps.ToDictionary(map => map, map => UtilityMaps.Positions(map, saved));
        // Lineups saved with a name from an earlier version show the one used now.
        string? Now(string map, string? name) => name is null || positions[map].Any(position => position.Name.Equals(name, StringComparison.OrdinalIgnoreCase))
            ? name : UtilityMaps.CurrentName(map, name);
        LineupPosition Shown(UtilityPosition position) => new(position.Name, position.DisplayName(language), position.NameUk, position.NameRu,
            position.Area?.Points.Select(point => new ShapePoint(point.X, point.Y)).ToArray() ?? [], position.BuiltIn, position.Zone);
        var perVideo = PerVideo(clips);
        return new LineupsPage(maps.Select(map => new LineupMap(map, UtilityMaps.NameOf(map), InPool(map),
                MapGuides.Find(map) is { } guide ? $"/api/v1/servers/{guildId}/games/cs2/lineups/maps/{map}/image?v={guide.Version}" : null,
                [.. positions[map].Select(Shown)], [.. UtilityMaps.HiddenPositions(map, saved).Select(Shown)])).ToArray(),
            clips.Select(clip => new Lineup(clip.Id, clip.VideoId, clip.Map, clip.Side, clip.Kind, Now(clip.Map, clip.Landing), Now(clip.Map, clip.ThrowFrom), clip.Provider, clip.Url, clip.EmbedUrl,
                clip is { ChannelId: { } channel, MessageId: { } message } ? $"https://discord.com/channels/{guildId}/{channel}/{message}" : null,
                clip.AddedBy, clip.AddedAt, CanEdit(clip), CanRemove(clip, perVideo), clip.StartsAt)).ToArray());
    }

    [HttpPost(Name = "addLineup")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Add(ulong guildId, LineupInput input, CancellationToken cancellationToken)
    {
        var outcome = input.With is not { } with
            ? (await library.AddAsync(guildId, UserId, input.Url ?? "", input.Map, input.Side, input.Kind, input.Landing, input.ThrowFrom, input.StartsAt, cancellationToken)).Outcome
            : await FindAsync(guildId, with, cancellationToken) is { } clip
                ? await library.AddToAsync(clip, UserId, input.Map, input.Side, input.Kind, input.Landing, input.ThrowFrom, input.StartsAt, cancellationToken)
                : AddOutcome.Dead;
        return outcome == AddOutcome.Added ? NoContent() : Refused(new ErrorDescriptor($"Lineups.{outcome}", $"App_Ln_Add_{outcome}"));
    }

    /// <summary>Anyone sorts a video nobody sorted yet; later only who added the video or the lineup and administrators change it.</summary>
    [HttpPut("{id:guid}", Name = "saveLineup")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Save(ulong guildId, Guid id, LineupInput input, CancellationToken cancellationToken)
    {
        if (await FindAsync(guildId, id, cancellationToken) is not { } clip || !CanEdit(clip))
            return Refused(NotYours);
        return UtilityMaps.CleanPosition(input.Landing) is not null
            && await library.UpdateAsync(guildId, UserId, id, input.Map, input.Side, input.Kind, input.Landing, input.ThrowFrom,
                input.StartGiven ? input.StartsAt : clip.StartsAt, cancellationToken)
            ? NoContent() : Refused(new ErrorDescriptor("Lineups.MissingDetails", "App_Ln_Add_MissingDetails"));
    }

    [HttpDelete("{id:guid}", Name = "removeLineup")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Remove(ulong guildId, Guid id, CancellationToken cancellationToken)
    {
        var clips = await store.ListAsync(guildId, cancellationToken);
        if (clips.FirstOrDefault(item => item.Id == id) is not { } clip || !CanRemove(clip, PerVideo(clips)))
            return Refused(NotYours);
        await store.RemoveAsync(guildId, id, cancellationToken);
        return NoContent();
    }

    /// <summary>Saves a spot's names and its shape on the map. A new name also changes the lineups that use it.</summary>
    [HttpPut("maps/{map}/positions", Name = "saveLineupPosition")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> SavePosition(ulong guildId, [MaxLength(40)] string map, PositionInput input, CancellationToken cancellationToken)
    {
        string mapId = UtilityMaps.IdFor(map);
        if (mapId.Length == 0)
            return Refused(NoMap);
        if (UtilityMaps.CleanPosition(input.Name) is not { } name)
            return Refused(new ErrorDescriptor("Lineups.Name", "App_Ln_NeedsName"));
        string? original = UtilityMaps.CleanPosition(input.Original);
        var positions = UtilityMaps.Positions(mapId, await store.PositionsAsync(guildId, cancellationToken));
        bool Is(UtilityPosition position, string? other) => position.Name.Equals(other, StringComparison.OrdinalIgnoreCase);
        if (original is not null && !positions.Any(position => Is(position, original)))
            return Refused(new ErrorDescriptor("Lineups.Gone", "App_Ln_PositionGone"));
        if (!name.Equals(original, StringComparison.OrdinalIgnoreCase) && positions.Any(position => Is(position, name)))
            return Refused(new ErrorDescriptor("Lineups.Exists", "App_Ln_PositionExists"));
        var area = input.Shape.Count == 0 ? null : PositionArea.Parse(new PositionArea([.. input.Shape.Select(point => new MapPoint(point.X, point.Y))]).Shape);
        if (area is null && input.Shape.Count > 0)
            return Refused(new ErrorDescriptor("Lineups.Shape", "App_Ln_TooFewPoints"));
        await store.SavePositionAsync(guildId, UtilityMaps.OnlyChanges(
            new UtilityPosition(mapId, name, UtilityMaps.CleanPosition(input.NameUk), UtilityMaps.CleanPosition(input.NameRu), area)), original, UserId, cancellationToken);
        return NoContent();
    }

    /// <summary>Removes a spot, or hides one of the game's common callouts. Lineups keep their landing.</summary>
    [HttpDelete("maps/{map}/positions", Name = "removeLineupPosition")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> RemovePosition(ulong guildId, [MaxLength(40)] string map, [FromQuery, Required, StringLength(40)] string name, CancellationToken cancellationToken)
    {
        string mapId = UtilityMaps.IdFor(map);
        if (mapId.Length == 0 || UtilityMaps.CleanPosition(name) is not { } clean)
            return Refused(NoMap);
        await store.RemovePositionAsync(guildId, mapId, clean, UtilityMaps.IsBuiltIn(mapId, clean), UserId, cancellationToken);
        return NoContent();
    }

    /// <param name="guildId">Read by <see cref="ServerMemberAttribute"/>.</param>
    [HttpGet("maps/{map}/image")]
    [ApiExplorerSettings(IgnoreApi = true)]
    public IActionResult Image(ulong guildId, [MaxLength(40)] string map) =>
        MapGuides.Find(UtilityMaps.IdFor(map)) is { } guide ? Pictures.Show(Response, new GroupImage("image/webp", guide.Picture, default)) : NotFound();

    /// <summary>Which channel holds which map's videos, and how far reading them got.</summary>
    [HttpGet("channels", Name = "getLineupChannels")]
    [ServerMember(Administrator = true)]
    public async Task<ActionResult<LineupChannelsPage>> Channels(ulong guildId, CancellationToken cancellationToken)
    {
        var saved = await library.ChannelsAsync(guildId, cancellationToken);
        var channels = (await discord.PlacesAsync(guildId, cancellationToken)).Channels;
        ulong? ChannelOf(string map) => saved.Count > 0
            ? saved.Where(pair => pair.Value == map).Select(pair => (ulong?)pair.Key).FirstOrDefault()
            : channels.Where(channel => UtilityMaps.FromChannel(channel.Name)?.Id == map).Select(channel => (ulong?)channel.Id).FirstOrDefault();
        var maps = MapIds(saved.Values).Select(map => new MapChannel(map, ChannelOf(map))).ToArray();
        return new LineupChannelsPage(maps, saved.Count == 0 && maps.Any(map => map.ChannelId is not null), channels, library.ScanFor(guildId));
    }

    [HttpPut("channels", Name = "saveLineupChannels")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> SaveChannels(ulong guildId, LineupChannelsInput input, CancellationToken cancellationToken)
    {
        var known = (await discord.PlacesAsync(guildId, cancellationToken)).Channels.Select(channel => channel.Id).ToHashSet();
        var chosen = input.Maps.Where(item => item.ChannelId is not null).Select(item => new UtilityChannel(item.ChannelId!.Value, UtilityMaps.IdFor(item.Map ?? ""))).ToArray();
        if (chosen.Any(item => item.Map.Length == 0 || !known.Contains(item.ChannelId)))
            return Refused(new ErrorDescriptor("Lineups.Channel", "App_Ln_NoChannel"));
        if (chosen.DistinctBy(item => item.ChannelId).Count() < chosen.Length)
            return Refused(new ErrorDescriptor("Lineups.SameChannel", "App_Ln_SameChannel"));
        await library.SetChannelsAsync(guildId, chosen, cancellationToken);
        return NoContent();
    }

    /// <summary>Makes a text channel named after the map and chooses it for the map.</summary>
    [HttpPost("maps/{map}/channel", Name = "createLineupChannel")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult<TextChannel>> CreateChannel(ulong guildId, [MaxLength(40)] string map, CancellationToken cancellationToken)
    {
        string mapId = UtilityMaps.IdFor(map);
        if (mapId.Length == 0)
            return Refused(NoMap);
        if (await discord.CreateChannelAsync(guildId, UtilityMaps.NameOf(mapId).ToLowerInvariant().Replace(' ', '-'), cancellationToken) is not { } channel)
            return Refused(new ErrorDescriptor("Settings.Channel", "App_Cfg_ChannelFailed"));
        var saved = await library.ChannelsAsync(guildId, cancellationToken);
        await library.SetChannelsAsync(guildId, saved.Where(pair => pair.Value != mapId && pair.Key != channel.Id).Select(pair => new UtilityChannel(pair.Key, pair.Value))
            .Append(new UtilityChannel(channel.Id, mapId)).ToArray(), cancellationToken);
        return channel;
    }

    /// <summary>Reads the map channels for videos that aren't here yet. It goes on after the answer.</summary>
    [HttpPost("scan", Name = "scanLineupChannels")]
    [ServerMember(Administrator = true)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status422UnprocessableEntity)]
    public async Task<ActionResult> Scan(ulong guildId, CancellationToken cancellationToken) =>
        await library.StartScanAsync(guildId, UserId, cancellationToken) ? NoContent() : Refused(new ErrorDescriptor("Lineups.Scan", "App_Ln_ScanRefused"));

    private bool Owns(UtilityClip clip) => Member.Administrator || clip.AddedBy == UserId;
    private bool CanEdit(UtilityClip clip) => !clip.Sorted || Owns(clip) || clip.SortedBy == UserId;

    /// <summary>The last lineup takes the video with it, so that one is up to who added the video.</summary>
    private bool CanRemove(UtilityClip clip, Dictionary<Guid, int> perVideo) => Owns(clip) || (clip.SortedBy == UserId && perVideo[clip.VideoId] > 1);

    private static Dictionary<Guid, int> PerVideo(IEnumerable<UtilityClip> clips) => clips.CountBy(clip => clip.VideoId).ToDictionary();

    private async Task<UtilityClip?> FindAsync(ulong guildId, Guid id, CancellationToken cancellationToken) =>
        (await store.ListAsync(guildId, cancellationToken)).FirstOrDefault(clip => clip.Id == id);

    private static bool InPool(string map) => Faceit.StartPool.Any(played => played.Id == map);

    /// <summary>The maps played now first, then the game's others, then any other the server uses.</summary>
    private static string[] MapIds(IEnumerable<string> used) =>
        [.. UtilityMaps.Known.Select(map => map.Id).OrderBy(map => !InPool(map)).Concat(used.Where(map => map.Length > 0).Distinct().Order(StringComparer.Ordinal)).Distinct()];
}
