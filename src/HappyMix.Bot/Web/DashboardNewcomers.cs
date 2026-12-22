using Discord;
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
    public static readonly string[] Views = ["queue", "regulars", "members", "temporary"];

    /// <summary>The server's regulars, with who marked them and when.</summary>
    public IReadOnlyList<(MemberProfile Profile, HappyMix.Application.Abstractions.Activity.RegularMark Mark, string MarkedBy)> Regulars { get; init; } = [];

    /// <summary>Everyone else who stays (not regular, not temporary), filtered by <see cref="Search"/> on that tab.</summary>
    public IReadOnlyList<MemberProfile> Members { get; init; } = [];

    public int MemberCount { get; init; }

    public string? Search { get; init; }

    /// <summary>Temporary invite links still tracked, and the channels one can be made for.</summary>
    public IReadOnlyList<TemporaryInvite> Invites { get; init; } = [];
    public IReadOnlyList<(ulong Id, string Name, bool Voice)> InviteChannels { get; init; } = [];
    public bool CanTrackInvites { get; init; }

    /// <summary>The link just made, shown once at the top of the page.</summary>
    public string? NewInvite { get; init; }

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
        var membership = Memberships.Of(HttpContext) ?? HappyMix.Application.Activity.Membership.Empty(guildId);
        var (profiles, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var staying = profiles.Values.Where(profile => profile.InServer && !profile.IsBot && !membership.Temporary.Contains(profile.Id)
            && all.All(newcomer => newcomer.UserId != profile.Id || newcomer.Status != NewcomerStatus.Pending)).ToArray();
        var others = staying.Where(profile => !membership.IsRegular(profile.Id)).ToArray();
        string? search = Request.Query["q"].ToString().Trim() is { Length: > 0 } typed ? typed : null;
        string Named(ulong id) => profiles.TryGetValue(id, out var profile) ? profile.DisplayName : id.ToString(System.Globalization.CultureInfo.InvariantCulture);
        return View("Newcomers", new NewcomersPage(guildId, guild.Name, NewcomersPage.Views.Contains(view) ? view! : "queue",
            all.Where(newcomer => newcomer.Status == NewcomerStatus.Pending).OrderBy(newcomer => newcomer.JoinedAt).ToArray(),
            all.Where(newcomer => newcomer.Status == NewcomerStatus.Temporary)
                .OrderBy(newcomer => newcomer.RemovedAt is null ? 0 : 1).ThenByDescending(newcomer => newcomer.DecidedAt).ToArray(),
            inVoice, guild.CurrentUser.GuildPermissions.KickMembers, NewcomerWatcher.Enabled(configuration),
            (await GetGuildZoneAsync(guildId, cancel)).Id, banner)
        {
            Regulars = membership.Regulars.Values.Where(mark => profiles.TryGetValue(mark.UserId, out var profile) && profile.InServer)
                .Select(mark => (profiles[mark.UserId], mark, Named(mark.MarkedBy)))
                .OrderBy(item => item.Item1.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray(),
            Members = others.Where(profile => search is null || profile.DisplayName.Contains(search, StringComparison.CurrentCultureIgnoreCase)
                    || (profile.Username?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false))
                .OrderBy(profile => profile.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray(),
            MemberCount = others.Length,
            Search = search,
            Invites = (await newcomers.InvitesAsync(guildId, cancel)).Where(invite => !invite.Expired(DateTimeOffset.UtcNow)).ToArray(),
            InviteChannels = guild.Channels.Where(channel => channel is INestedChannel and not SocketCategoryChannel and not SocketThreadChannel
                    && guild.CurrentUser.GetPermissions((IGuildChannel)channel).CreateInstantInvite)
                .OrderBy(channel => channel is SocketVoiceChannel ? 0 : 1).ThenBy(channel => channel.Position)
                .Select(channel => (channel.Id, channel.Name, channel is SocketVoiceChannel)).ToArray(),
            CanTrackInvites = guild.CurrentUser.GuildPermissions.ManageGuild,
            NewInvite = TempData["NewcomerInvite"] as string
        });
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
                NewcomerResult(await watcher.MarkTemporaryAsync(guild, userId, admin.Id, cancel) switch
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

    /// <summary>A guest invite link: whoever joins with it is temporary at once and stays until they've been in voice and left it.</summary>
    [HttpPost("/newcomers/{guildId}/invite")]
    public async Task<IActionResult> TemporaryInvite(ulong guildId, ulong channelId, int uses, int hours, [FromServices] NewcomerWatcher watcher)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild || await GetDiscordMemberAsync(guildId) is not { } admin)
            return StatusCode(StatusCodes.Status403Forbidden);
        var (invite, problem) = await watcher.CreateInviteAsync(guild, channelId,  admin.Id,
            HappyMix.Application.Abstractions.Activity.TemporaryInvites.UseChoices.Contains(uses) ? uses : 1,
            HappyMix.Application.Abstractions.Activity.TemporaryInvites.HourChoices.Contains(hours) ? hours : 24, HttpContext.RequestAborted);
        if (invite is null)
            NewcomerResult((text[problem!].Value, "error"));
        else
        {
            TempData["NewcomerInvite"] = invite.Url;
            NewcomerResult((text["Newcomers_InviteMade"].Value, "success"));
        }
        return Redirect($"/newcomers/{guildId}?view=temporary");
    }

    private void NewcomerResult((string Message, string Kind) result)
    {
        TempData["NewcomerMessage"] = result.Message;
        TempData["NewcomerKind"] = result.Kind;
    }
}
