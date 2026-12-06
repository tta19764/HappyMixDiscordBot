using HappyMix.Application.Abstractions.Utility;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The position editor form: names in three languages, the area drawn on the map, and the name it had before.</summary>
public sealed class UtilityPositionForm
{
    public string? Map { get; set; }
    public string? Original { get; set; }
    public string? Name { get; set; }
    public string? NameUk { get; set; }
    public string? NameRu { get; set; }
    /// <summary>The drawn shape as "x,y x,y …" (invariant numbers); empty clears it.</summary>
    public string? Shape { get; set; }
}

public sealed partial class DashboardController
{
    /// <summary>Map pictures are kept small enough for the database and a page load.</summary>
    private const int MaxMapImageBytes = 4 * 1024 * 1024;

    /// <summary>The Positions tab: each map's positions, their names in three languages and their areas on the map picture.</summary>
    [HttpGet("/game-features/{guildId}/cs2/positions")]
    public async Task<IActionResult> UtilityPositions(ulong guildId, string? map, [FromServices] IUtilityStore store)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var banner = TempData[UtilityBanner] is string title
            ? new BannerModel(TempData[UtilityBanner + "Kind"] as string ?? "success", title, TempData[UtilityBanner + "Text"] as string)
            : null;
        var clips = await store.ListAsync(guildId, HttpContext.RequestAborted);
        return View("Cs2Positions", new UtilityPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, member.Id, clips,
            await store.PositionsAsync(guildId, HttpContext.RequestAborted), string.IsNullOrWhiteSpace(map) ? UtilityMaps.Known[0].Id : UtilityMaps.IdFor(map),
            null, null, null, [], null, banner)
        {
            MapImages = await store.MapImagesAsync(guildId, HttpContext.RequestAborted),
            Language = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName
        });
    }

    /// <summary>Saves a position (new, renamed, translated or with a new area). Any member can; renaming updates the lineups.</summary>
    [HttpPost("/game-features/{guildId}/cs2/positions/save")]
    public async Task<IActionResult> SaveUtilityPosition(ulong guildId, UtilityPositionForm form, [FromServices] IUtilityStore store)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        string map = UtilityMaps.IdFor(form.Map ?? "");
        string? name = UtilityMaps.CleanPosition(form.Name);
        if (map.Length == 0 || name is null)
            return PositionsDone(guildId, map, text["Util_PositionNeedsName"].Value, true);
        string? original = UtilityMaps.CleanPosition(form.Original);
        var positions = UtilityMaps.Positions(map, await store.PositionsAsync(guildId, HttpContext.RequestAborted));
        if (!name.Equals(original, StringComparison.OrdinalIgnoreCase) && positions.Any(position => position.Name.Equals(name, StringComparison.OrdinalIgnoreCase)))
            return PositionsDone(guildId, map, text["Util_PositionExists", name].Value, true);
        await store.SavePositionAsync(guildId, new UtilityPosition(map, name, UtilityMaps.CleanPosition(form.NameUk), UtilityMaps.CleanPosition(form.NameRu),
            PositionArea.Parse(form.Shape)), original, member.Id, HttpContext.RequestAborted);
        return PositionsDone(guildId, map, text["Util_PositionSaved", name].Value, false, name);
    }

    /// <summary>Admins: removes a position (built-in callouts are hidden). Lineups keep their landing names.</summary>
    [HttpPost("/game-features/{guildId}/cs2/positions/delete")]
    public async Task<IActionResult> DeleteUtilityPosition(ulong guildId, string? map, string? original, [FromServices] IUtilityStore store)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        string mapId = UtilityMaps.IdFor(map ?? "");
        if (UtilityMaps.CleanPosition(original) is not { } clean || mapId.Length == 0)
            return PositionsDone(guildId, mapId, text["That_didn_t_work"].Value, true);
        await store.RemovePositionAsync(guildId, mapId, clean, UtilityMaps.IsBuiltIn(mapId, clean), member.Id, HttpContext.RequestAborted);
        return PositionsDone(guildId, mapId, text["Util_PositionRemoved", clean].Value, false);
    }

    /// <summary>Admins: uploads (or with remove, deletes) a map's picture. PNG, JPEG or WebP up to 4 MB.</summary>
    [HttpPost("/game-features/{guildId}/cs2/positions/image")]
    [RequestSizeLimit(MaxMapImageBytes + 64 * 1024)]
    public async Task<IActionResult> SaveUtilityMapImage(ulong guildId, string? map, IFormFile? image, bool remove, [FromServices] IUtilityStore store)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        string mapId = UtilityMaps.IdFor(map ?? "");
        if (mapId.Length == 0)
            return PositionsDone(guildId, mapId, text["That_didn_t_work"].Value, true);
        if (remove)
        {
            await store.SetMapImageAsync(guildId, mapId, null, null, HttpContext.RequestAborted);
            return PositionsDone(guildId, mapId, text["Util_MapImageRemoved"].Value, false);
        }
        if (image is null || image.Length == 0 || image.Length > MaxMapImageBytes || !ImageNameAllowed(image.FileName))
            return PositionsDone(guildId, mapId, text["Util_MapImageInvalid"].Value, true);
        using var buffer = new MemoryStream();
        await image.CopyToAsync(buffer, HttpContext.RequestAborted);
        byte[] data = buffer.ToArray();
        if (ImageType(data) is not { } type)
            return PositionsDone(guildId, mapId, text["Util_MapImageInvalid"].Value, true);
        await store.SetMapImageAsync(guildId, mapId, type, data, HttpContext.RequestAborted);
        return PositionsDone(guildId, mapId, text["Util_MapImageSaved"].Value, false);
    }

    /// <summary>A map's picture, for members of the server; its address changes when it's replaced, so it's cached long.</summary>
    [HttpGet("/game-features/{guildId}/cs2/utility/maps/{map}/image")]
    public async Task<IActionResult> UtilityMapImage(ulong guildId, string map, [FromServices] IUtilityStore store)
    {
        if (await GetDiscordMemberAsync(guildId) is null)
            return NotMember();
        if (await store.MapImageAsync(guildId, UtilityMaps.IdFor(map), HttpContext.RequestAborted) is not { } image)
            return NotFound();
        Response.Headers.CacheControl = "private, max-age=31536000, immutable";
        return File(image.Data, image.ContentType);
    }

    /// <summary>The picture's type from its first bytes (PNG, JPEG or WebP); null for anything else.</summary>
    /// <summary>Picture files are taken only with a PNG, JPEG or WebP extension (the content is checked too, by <see cref="ImageType"/>).</summary>
    internal static bool ImageNameAllowed(string? fileName) =>
        Path.GetExtension(fileName ?? "").ToLowerInvariant() is ".png" or ".jpg" or ".jpeg" or ".webp";

    internal static string? ImageType(ReadOnlySpan<byte> data) =>
        data.Length > 12 && data[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }) ? "image/png"
        : data.Length > 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF ? "image/jpeg"
        : data.Length > 12 && data[..4].SequenceEqual("RIFF"u8) && data[8..12].SequenceEqual("WEBP"u8) ? "image/webp"
        : null;

    private RedirectResult PositionsDone(ulong guildId, string map, string title, bool failed, string? focus = null)
    {
        TempData[UtilityBanner] = title;
        TempData[UtilityBanner + "Kind"] = failed ? "error" : "success";
        string query = map.Length == 0 ? "" : "?map=" + Uri.EscapeDataString(map);
        return Redirect($"/game-features/{guildId}/cs2/positions{query}#{(focus is null ? "editor" : "pos-" + Uri.EscapeDataString(focus))}");
    }
}
