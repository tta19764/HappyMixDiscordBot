using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Clips;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The server's Outplayed clip library: all clips, the server's favourites, the viewer's own clips or favourites.</summary>
public sealed record ClipsPage(ulong GuildId, string GuildName, bool IsAdmin, ClipLibrary Library, MemberNames Names, bool Scanning, BannerModel? Banner)
{
    /// <summary>Each view's address part and label.</summary>
    public static readonly (ClipView View, string Path, string Label, string Icon)[] Views =
    [
        (ClipView.All, "", "Clips_All", "films"),
        (ClipView.Favorites, "favorites", "Clips_Favorites", "sparkle"),
        (ClipView.Mine, "mine", "Clips_Mine", "user"),
        (ClipView.MyFavorites, "mine/favorites", "Clips_MyFavorites", "sparkle")
    ];

    public string Url(ClipView view, string? game = null, int page = 1)
    {
        string path = Views.First(item => item.View == view).Path;
        var query = new List<string>();
        if (game is not null)
            query.Add("game=" + Uri.EscapeDataString(game));
        if (page > 1)
            query.Add("page=" + page.ToString(System.Globalization.CultureInfo.InvariantCulture));
        return $"/clips/{GuildId}" + (path.Length > 0 ? "/" + path : "") + (query.Count > 0 ? "?" + string.Join('&', query) : "");
    }

    /// <summary>This page's address, for coming back after a button.</summary>
    public string Here => Url(Library.View, Library.Game, Library.Page);
}

public sealed partial class DashboardController
{
    [HttpGet("/clips/{guildId}")]
    public Task<IActionResult> Clips(ulong guildId, string? game, [FromServices] OutplayedClipWatcher watcher, int page = 1) =>
        ClipsAsync(guildId, ClipView.All, game, page, watcher);

    [HttpGet("/clips/{guildId}/favorites")]
    public Task<IActionResult> ClipFavorites(ulong guildId, string? game, [FromServices] OutplayedClipWatcher watcher, int page = 1) =>
        ClipsAsync(guildId, ClipView.Favorites, game, page, watcher);

    [HttpGet("/clips/{guildId}/mine")]
    public Task<IActionResult> MyClips(ulong guildId, string? game, [FromServices] OutplayedClipWatcher watcher, int page = 1) =>
        ClipsAsync(guildId, ClipView.Mine, game, page, watcher);

    [HttpGet("/clips/{guildId}/mine/favorites")]
    public Task<IActionResult> MyClipFavorites(ulong guildId, string? game, [FromServices] OutplayedClipWatcher watcher, int page = 1) =>
        ClipsAsync(guildId, ClipView.MyFavorites, game, page, watcher);

    private async Task<IActionResult> ClipsAsync(ulong guildId, ClipView view, string? game, int page, OutplayedClipWatcher watcher)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var library = (await sender.Send(new GetClipLibraryQuery(guildId, member.Id, view, game, page, ClipChannels(guildId, member, watcher)), cancel)).Value;
        var (members, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Clips", new ClipsPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, library, new MemberNames(members, available),
            watcher.Scanning(guildId), TakeBanner()));
    }

    /// <summary>Administrators see clips from every channel; everyone else only from channels they can open.</summary>
    private static IReadOnlyCollection<ulong>? ClipChannels(ulong guildId, Discord.Rest.RestGuildUser member, OutplayedClipWatcher watcher) =>
        member.GuildPermissions.Administrator ? null : watcher.VisibleChannels(guildId, member);

    [HttpPost("/clips/{guildId}/{clipId}/favorite")]
    public async Task<IActionResult> SetClipFavorite(ulong guildId, string clipId, bool server, bool favorite, string? back,
        [FromServices] OutplayedClipWatcher watcher)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        var cancel = HttpContext.RequestAborted;
        // Only clips the member can see can be marked.
        if ((await sender.Send(new GetClipQuery(guildId, clipId, ClipChannels(guildId, member, watcher)), cancel)).Value is null)
            return NotFound();
        await sender.Send(new SetClipFavoriteCommand(guildId, clipId, member.Id, server, favorite), cancel);
        return Redirect(ClipBack(guildId, back) + "#clip-" + Uri.EscapeDataString(clipId));
    }

    [HttpPost("/clips/{guildId}/{clipId}/delete")]
    public async Task<IActionResult> DeleteClip(ulong guildId, string clipId, string? back, [FromServices] OutplayedClipWatcher watcher)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        var removed = (await sender.Send(new RemoveClipCommand(guildId, clipId), HttpContext.RequestAborted)).Value;
        if (removed is null)
            TempData["MessageTitle"] = text["Clips_DeleteMissing"].Value;
        else if (await watcher.DeleteMessageAsync(guildId, removed.ChannelId, removed.MessageId))
            TempData["MessageTitle"] = text["Clips_Deleted"].Value;
        else
        {
            TempData["MessageTitle"] = text["Clips_DeletedHere"].Value;
            TempData["Message"] = text["Clips_DeletedHereText"].Value;
            TempData["MessageKind"] = "error";
        }
        return Redirect(ClipBack(guildId, back));
    }

    [HttpPost("/clips/{guildId}/scan")]
    public async Task<IActionResult> ScanClips(ulong guildId, [FromServices] OutplayedClipWatcher watcher)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        if (!member.GuildPermissions.Administrator)
            return Forbid();
        bool started = watcher.StartScan(guildId);
        TempData["MessageTitle"] = text[started ? "Clips_ScanStarted" : "Clips_ScanBusy"].Value;
        TempData["MessageKind"] = started ? "success" : "info";
        return Redirect($"/clips/{guildId}");
    }

    /// <summary>Back to the clip page the button was on; only addresses of this server's clip pages are followed.</summary>
    private static string ClipBack(ulong guildId, string? back) =>
        back is { Length: > 0 } && back.StartsWith($"/clips/{guildId}", StringComparison.Ordinal) && !back.Contains("//", StringComparison.Ordinal)
            ? back : $"/clips/{guildId}";
}
