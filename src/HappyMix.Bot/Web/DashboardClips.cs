using HappyMix.Application.Clips;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>The server's Outplayed clip library: one game or all, newest first.</summary>
public sealed record ClipsPage(ulong GuildId, string GuildName, bool IsAdmin, ClipLibrary Library, MemberNames Names, bool Scanning, BannerModel? Banner)
{
    public string Url(string? game, int page = 1) =>
        $"/clips/{GuildId}" + (game is null ? (page > 1 ? $"?page={page}" : "") : $"?game={Uri.EscapeDataString(game)}" + (page > 1 ? $"&page={page}" : ""));
}

public sealed partial class DashboardController
{
    [HttpGet("/clips/{guildId}")]
    public async Task<IActionResult> Clips(ulong guildId, string? game, int page = 1, [FromServices] OutplayedClipWatcher? watcher = null)
    {
        if (await GetDiscordMemberAsync(guildId) is not { } member)
            return NotMember();
        RememberServer(guildId);
        var cancel = HttpContext.RequestAborted;
        var library = (await sender.Send(new GetClipLibraryQuery(guildId, game, page), cancel)).Value;
        var (members, available) = await memberDirectory.GetMembersAsync(guildId, cancel);
        ViewData["NavGuildName"] = GuildName(guildId);
        return View("Clips", new ClipsPage(guildId, GuildName(guildId), member.GuildPermissions.Administrator, library, new MemberNames(members, available),
            watcher?.Scanning(guildId) == true, TakeBanner()));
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
}
