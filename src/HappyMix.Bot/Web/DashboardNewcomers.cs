using Discord.WebSocket;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>
/// The join queue page: members who joined and wait for an administrator's decision, and the temporary members (waiting to
/// leave voice, removed, or gone on their own).
/// </summary>
public sealed record NewcomersPage(ulong GuildId, string GuildName, string View, IReadOnlyList<Newcomer> Queue, IReadOnlyList<Newcomer> Temporary,
    IReadOnlySet<ulong> InVoice, bool CanKick, bool QueueOn, string TimeZone, BannerModel? Banner)
{
    public static readonly string[] Views = ["queue", "temporary"];

    public string Url(string? view = null) => $"/newcomers/{GuildId}?view={view ?? View}";
}

public sealed partial class DashboardController
{
    [HttpGet("/newcomers/{guildId}")]
    public async Task<IActionResult> Newcomers(ulong guildId, string? view, [FromServices] INewcomerStore newcomers, [FromServices] IConfiguration configuration)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild)
            return await ActivityForbiddenAsync(guildId);
        RememberServer(guildId);
        ViewData["NavGuildName"] = guild.Name;
        var cancel = HttpContext.RequestAborted;
        var all = await newcomers.ListAsync(guildId, cancel);
        var inVoice = guild.Users.Where(user => user.VoiceChannel is not null).Select(user => user.Id).ToHashSet();
        var banner = TempData["NewcomerMessage"] is string message ? new BannerModel(TempData["NewcomerKind"] as string ?? "success", message) : null;
        return View("Newcomers", new NewcomersPage(guildId, guild.Name, NewcomersPage.Views.Contains(view) ? view! : "queue",
            all.Where(newcomer => newcomer.Status == NewcomerStatus.Pending).OrderBy(newcomer => newcomer.JoinedAt).ToArray(),
            all.Where(newcomer => newcomer.Status == NewcomerStatus.Temporary)
                .OrderBy(newcomer => newcomer.RemovedAt is null ? 0 : 1).ThenByDescending(newcomer => newcomer.DecidedAt).ToArray(),
            inVoice, guild.CurrentUser.GuildPermissions.KickMembers, NewcomerWatcher.Enabled(configuration),
            (await GetGuildZoneAsync(guildId, cancel)).Id, banner));
    }

    /// <summary>An administrator's decision on a member in the queue (or "keep" for a temporary member still in the server).</summary>
    [HttpPost("/newcomers/{guildId}/{userId}/{decision}")]
    public async Task<IActionResult> DecideNewcomer(ulong guildId, ulong userId, string decision, string? back, [FromServices] NewcomerWatcher watcher,
        [FromServices] INewcomerStore newcomers)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild || await GetDiscordMemberAsync(guildId) is not { } admin)
            return StatusCode(StatusCodes.Status403Forbidden);
        var cancel = HttpContext.RequestAborted;
        string name = (await newcomers.GetAsync(guildId, userId, cancel))?.Name ?? userId.ToString(System.Globalization.CultureInfo.InvariantCulture);
        switch (decision)
        {
            case "regular":
                NewcomerResult(await watcher.MarkRegularAsync(guildId, userId, admin.Id, cancel)
                    ? (text["Newcomers_KeptRegular", name].Value, "success") : (text["Newcomers_Stale"].Value, "warning"));
                break;
            case "temporary":
                NewcomerResult(await watcher.MarkTemporaryAsync(guild, userId, admin, cancel) switch
                {
                    TemporaryOutcome.Removed => (text["Newcomers_Removed", name].Value, "success"),
                    TemporaryOutcome.WaitingForVoice => (text["Newcomers_WaitingVoice", name].Value, "success"),
                    TemporaryOutcome.Failed => (text["Newcomers_RemoveFailed", name].Value, "error"),
                    _ => (text["Newcomers_Stale"].Value, "warning")
                });
                break;
            case "remove":
                NewcomerResult(await watcher.RemoveNowAsync(guild, userId, cancel)
                    ? (text["Newcomers_Removed", name].Value, "success") : (text["Newcomers_RemoveFailed", name].Value, "error"));
                break;
            default:
                return NotFound();
        }
        return Redirect($"/newcomers/{guildId}?view={(back == "temporary" ? "temporary" : "queue")}");
    }

    private void NewcomerResult((string Message, string Kind) result)
    {
        TempData["NewcomerMessage"] = result.Message;
        TempData["NewcomerKind"] = result.Kind;
    }
}
