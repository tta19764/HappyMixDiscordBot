using HappyMix.Application.Abstractions.Utility;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>
/// The CS2 Utility page: the server's lineup videos by map, side, grenade and landing spot, videos found by a channel
/// scan waiting to be sorted, and forms to add or sort one. <see cref="Positions"/> are the server's own position names.
/// </summary>
public sealed record UtilityPage(ulong GuildId, string GuildName, bool IsAdmin, ulong UserId, IReadOnlyList<UtilityClip> Clips,
    IReadOnlyList<UtilityPosition> Positions, string? Map, UtilitySide? Side, UtilityKind? Kind, string? Query,
    IReadOnlyList<(ulong Id, string Name)> Categories, UtilityScanReport? Scan, BannerModel? Banner)
{
    /// <summary>The server's map channels (channel id → map); empty until an admin sets them.</summary>
    public IReadOnlyDictionary<ulong, string> MapChannels { get; init; } = new Dictionary<ulong, string>();

    /// <summary>When each map's uploaded picture last changed, by map (maps without a picture are missing).</summary>
    public IReadOnlyDictionary<string, DateTimeOffset> MapImages { get; init; } = new Dictionary<string, DateTimeOffset>();

    /// <summary>The viewer's two-letter language, for position names.</summary>
    public string Language { get; init; } = "en";

    /// <summary>The map shown on the map view: the chosen one, else the map with most sorted lineups, else Mirage.</summary>
    public string CurrentMap => Map ?? Clips.Where(clip => clip.Sorted).GroupBy(clip => clip.Map).OrderByDescending(group => group.Count())
        .Select(group => group.Key).FirstOrDefault() ?? UtilityMaps.Known[0].Id;

    /// <summary>The address of a map's picture (changes when it's replaced), or null without one.</summary>
    public string? ImageUrl(string map) => MapImages.TryGetValue(map, out var at)
        ? $"/game-features/{GuildId}/cs2/utility/maps/{Uri.EscapeDataString(map)}/image?v={at.ToUnixTimeSeconds()}" : null;

    /// <summary>The map's positions with their names and areas.</summary>
    public IReadOnlyList<UtilityPosition> PositionsOn(string map) => UtilityMaps.Positions(map, Positions);

    /// <summary>A position's name in the viewer's language; names not in the list are shown as stored.</summary>
    public string PositionName(string map, string? name) => name is null ? "" :
        PositionsOn(map).FirstOrDefault(position => position.Name.Equals(name, StringComparison.OrdinalIgnoreCase))?.DisplayName(Language) ?? name;

    /// <summary>A position's area, if it has one.</summary>
    public PositionArea? AreaOf(string map, string? name) => name is null ? null :
        PositionsOn(map).FirstOrDefault(position => position.Name.Equals(name, StringComparison.OrdinalIgnoreCase))?.Area;

    /// <summary>The server's text channels, for picking map channels (admins only).</summary>
    public IReadOnlyList<(ulong Id, string Name, string? Category)> TextChannels { get; init; } = [];

    /// <summary>
    /// The channel shown for a map in the settings: the saved one, or (before any is saved) a channel whose name matches.
    /// </summary>
    public ulong? ChannelFor(string map) => MapChannels.Count > 0
        ? MapChannels.Where(pair => pair.Value == map).Select(pair => (ulong?)pair.Key).FirstOrDefault()
        : TextChannels.Where(channel => UtilityMaps.FromChannel(channel.Name)?.Id == map).Select(channel => (ulong?)channel.Id).FirstOrDefault();

    public string Url => $"/game-features/{GuildId}/cs2/utility";

    /// <summary>The known maps and any other map in the library, in the known order first.</summary>
    public IReadOnlyList<string> Maps => UtilityMaps.Known.Select(map => map.Id)
        .Concat(Clips.Select(clip => clip.Map).Concat(MapChannels.Values).Distinct().Order(StringComparer.Ordinal)).Distinct().ToArray();

    public IReadOnlyList<string> PositionsFor(string map) => UtilityMaps.PositionsFor(map, Positions);

    /// <summary>Sorted videos matching the filters.</summary>
    public IEnumerable<UtilityClip> Shown => Clips.Where(clip => clip.Sorted && (Map is null || clip.Map == Map)
        && (Side is null || clip.Side == Side) && (Kind is null || clip.Kind == Kind)
        && (string.IsNullOrWhiteSpace(Query) || clip.Landing!.Contains(Query.Trim(), StringComparison.OrdinalIgnoreCase)
            || (clip.ThrowFrom?.Contains(Query.Trim(), StringComparison.OrdinalIgnoreCase) ?? false)));

    /// <summary>Scanned videos still missing their side, grenade or landing, for the chosen map if any.</summary>
    public IEnumerable<UtilityClip> Unsorted => Clips.Where(clip => !clip.Sorted && (Map is null || clip.Map == Map)).OrderBy(clip => clip.AddedAt);

    /// <summary>Anyone may sort an unsorted video; a sorted one is changed or removed by whoever added it, or an admin.</summary>
    public bool CanEdit(UtilityClip clip) => !clip.Sorted || IsAdmin || clip.AddedBy == UserId;

    public bool CanRemove(UtilityClip clip) => IsAdmin || clip.AddedBy == UserId;
}

/// <summary>The add and sort forms: a link (adding only), the map, side, grenade, landing and optional throwing spot.</summary>
public sealed class UtilityForm
{
    public string? Link { get; set; }
    public string? Map { get; set; }
    public UtilitySide? Side { get; set; }
    public UtilityKind? Kind { get; set; }
    public string? Landing { get; set; }
    public string? From { get; set; }
    /// <summary>A landing area drawn on the map (parts of the picture), saved for the landing position.</summary>
    public double? LandingX { get; set; }
    public double? LandingY { get; set; }
    public double? LandingW { get; set; }
    public double? LandingH { get; set; }
}

public sealed partial class DashboardController
{
    private const string UtilityBanner = "UtilityBanner";

    [HttpGet("/game-features/{guildId}/cs2/utility")]
    public async Task<IActionResult> Utility(ulong guildId, string? map, UtilitySide? side, UtilityKind? kind, string? q,
        [FromServices] IUtilityStore store, [FromServices] UtilityLibrary library)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        bool admin = member.GuildPermissions.Administrator;
        var guild = discord.GetGuild(guildId);
        var categories = admin && guild is not null
            ? guild.CategoryChannels.OrderBy(category => category.Position).Select(category => (category.Id, category.Name)).ToArray() : [];
        var textChannels = admin && guild is not null
            ? guild.TextChannels.OrderBy(channel => channel.Category?.Position ?? -1).ThenBy(channel => channel.Position)
                .Select(channel => (channel.Id, channel.Name, channel.Category?.Name)).ToArray() : [];
        var banner = TempData[UtilityBanner] is string title
            ? new BannerModel(TempData[UtilityBanner + "Kind"] as string ?? "success", title, TempData[UtilityBanner + "Text"] as string)
            : null;
        return View("Cs2Utility", new UtilityPage(guildId, GuildName(guildId), admin, member.Id,
            await store.ListAsync(guildId, HttpContext.RequestAborted), await store.PositionsAsync(guildId, HttpContext.RequestAborted),
            string.IsNullOrWhiteSpace(map) ? null : UtilityMaps.IdFor(map), side, kind, q, categories, library.ScanFor(guildId), banner)
        {
            MapChannels = await library.ChannelsAsync(guildId, HttpContext.RequestAborted),
            TextChannels = textChannels,
            MapImages = await store.MapImagesAsync(guildId, HttpContext.RequestAborted),
            Language = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName
        });
    }

    [HttpPost("/game-features/{guildId}/cs2/utility/add")]
    public async Task<IActionResult> AddUtility(ulong guildId, UtilityForm form, [FromServices] UtilityLibrary library, [FromServices] IUtilityStore store)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var (outcome, clip) = await library.AddAsync(guildId, member.Id, form.Link ?? "", form.Map ?? "", form.Side, form.Kind, form.Landing, form.From,
            HttpContext.RequestAborted);
        // A landing area drawn on the map is saved for the landing position (new or existing).
        if (clip is { Landing: { } landing } && PositionArea.From(form.LandingX, form.LandingY, form.LandingW, form.LandingH) is { } area)
        {
            var existing = UtilityMaps.Positions(clip.Map, await store.PositionsAsync(guildId, HttpContext.RequestAborted))
                .FirstOrDefault(position => position.Name.Equals(landing, StringComparison.OrdinalIgnoreCase));
            await store.SavePositionAsync(guildId, (existing ?? new UtilityPosition(clip.Map, landing)) with { Area = area }, null, member.Id,
                HttpContext.RequestAborted);
        }
        return UtilityDone(guildId, clip?.Map ?? form.Map, text[$"Util_Add_{outcome}"].Value, null, outcome != AddOutcome.Added);
    }

    [HttpPost("/game-features/{guildId}/cs2/utility/{id:guid}/save")]
    public async Task<IActionResult> SaveUtility(ulong guildId, Guid id, UtilityForm form, [FromServices] IUtilityStore store,
        [FromServices] UtilityLibrary library)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var clip = (await store.ListAsync(guildId, HttpContext.RequestAborted)).FirstOrDefault(item => item.Id == id);
        bool allowed = clip is not null && (!clip.Sorted || member.GuildPermissions.Administrator || clip.AddedBy == member.Id);
        bool saved = allowed && await library.UpdateAsync(guildId, member.Id, id, form.Map ?? clip!.Map, form.Side, form.Kind, form.Landing, form.From,
            HttpContext.RequestAborted);
        return UtilityDone(guildId, form.Map ?? clip?.Map, saved ? text["Util_Saved"].Value : text["That_didn_t_work"].Value, null, !saved);
    }

    [HttpPost("/game-features/{guildId}/cs2/utility/{id:guid}/delete")]
    public async Task<IActionResult> DeleteUtility(ulong guildId, Guid id, [FromServices] IUtilityStore store)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var clip = (await store.ListAsync(guildId, HttpContext.RequestAborted)).FirstOrDefault(item => item.Id == id);
        bool removed = clip is not null && (member.GuildPermissions.Administrator || clip.AddedBy == member.Id)
            && await store.RemoveAsync(guildId, id, HttpContext.RequestAborted);
        return UtilityDone(guildId, clip?.Map, removed ? text["Util_Removed"].Value : text["That_didn_t_work"].Value, null, !removed);
    }

    /// <summary>Saves which channel holds which map: one channel per map row, plus an optional extra map by name.</summary>
    [HttpPost("/game-features/{guildId}/cs2/utility/channels")]
    public async Task<IActionResult> SaveUtilityChannels(ulong guildId, string[]? maps, string[]? channels, string? extraMap, ulong? extraChannel,
        [FromServices] UtilityLibrary library)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        var guild = discord.GetGuild(guildId);
        var chosen = (maps ?? []).Zip(channels ?? [])
            .Select(pair => (Map: UtilityMaps.IdFor(pair.First), Channel: ulong.TryParse(pair.Second, out ulong id) ? id : 0))
            .Append((Map: UtilityMaps.IdFor(extraMap ?? ""), Channel: extraChannel ?? 0))
            .Where(pair => pair.Map.Length > 0 && pair.Channel != 0 && guild?.GetTextChannel(pair.Channel) is not null)
            .Select(pair => new UtilityChannel(pair.Channel, pair.Map)).ToArray();
        await library.SetChannelsAsync(guildId, chosen, HttpContext.RequestAborted);
        return UtilityDone(guildId, null, text["Util_ChannelsSaved", chosen.Length].Value, null, false, "channels");
    }

    /// <summary>Creates a text channel for a map (in the chosen category) and sets it as that map's channel.</summary>
    [HttpPost("/game-features/{guildId}/cs2/utility/channels/create")]
    public async Task<IActionResult> CreateUtilityChannel(ulong guildId, string? createMap, ulong? categoryId, [FromServices] UtilityLibrary library)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator || discord.GetGuild(guildId) is not { } guild)
            return Forbid();
        string map = UtilityMaps.IdFor(createMap ?? "");
        if (map.Length == 0)
            return UtilityDone(guildId, null, text["That_didn_t_work"].Value, null, true, "channels");
        try
        {
            string name = UtilityMaps.NameOf(map).ToLowerInvariant().Replace(' ', '-');
            var created = await guild.CreateTextChannelAsync(name, properties =>
            {
                if (categoryId is { } category && guild.GetCategoryChannel(category) is not null)
                    properties.CategoryId = category;
            });
            var current = await library.ChannelsAsync(guildId, HttpContext.RequestAborted);
            await library.SetChannelsAsync(guildId, current.Where(pair => pair.Value != map).Select(pair => new UtilityChannel(pair.Key, pair.Value))
                .Append(new UtilityChannel(created.Id, map)).ToArray(), HttpContext.RequestAborted);
            return UtilityDone(guildId, null, text["Util_ChannelCreated", "#" + name].Value, null, false, "channels");
        }
        catch (Discord.Net.HttpException error)
        {
            return UtilityDone(guildId, null, text["That_didn_t_work"].Value, error.Reason ?? error.Message, true, "channels");
        }
    }

    [HttpPost("/game-features/{guildId}/cs2/utility/scan")]
    public async Task<IActionResult> ScanUtility(ulong guildId, [FromServices] UtilityLibrary library)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        bool started = await library.StartScanAsync(guildId, member.Id, HttpContext.RequestAborted);
        return UtilityDone(guildId, null, started ? text["Util_ScanStarted"].Value : text["Util_ScanNotStarted"].Value,
            started ? text["Util_ScanStartedHelp"].Value : null, !started, "scan");
    }

    private RedirectResult UtilityDone(ulong guildId, string? map, string title, string? body, bool failed, string anchor = "library")
    {
        TempData[UtilityBanner] = title;
        TempData[UtilityBanner + "Text"] = body;
        TempData[UtilityBanner + "Kind"] = failed ? "error" : "success";
        string query = string.IsNullOrWhiteSpace(map) ? "" : "?map=" + Uri.EscapeDataString(UtilityMaps.IdFor(map));
        return Redirect($"/game-features/{guildId}/cs2/utility{query}#{anchor}");
    }
}
