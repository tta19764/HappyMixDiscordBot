using Discord;
using Discord.WebSocket;
using HappyMix.Application.Live;
using HappyMix.Application.Stats;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>One member on the settings overview: their choices, and what Discord shows for them right now.</summary>
public sealed record MemberSettingsRow(MemberProfile Profile, MemberSettings Settings, IReadOnlyList<string> DiscordShows, string? DiscordGame);

/// <summary>Administrators see every member's personal settings; only bot owners may change them.</summary>
public sealed record MemberSettingsPage(ulong GuildId, string GuildName, IReadOnlyList<MemberSettingsRow> Rows, bool CanChange, bool DiscordStatuses,
    string Filter, string? Search, BannerModel? Banner)
{
    public static readonly string[] Filters = ["all", "playing", "hidden", "off"];

    public string Url(string? filter = null) => $"/settings/{GuildId}/members?filter={filter ?? Filter}" + (Search is { Length: > 0 } search ? "&q=" + Uri.EscapeDataString(search) : "");

    public int Count(string filter) => Rows.Count(row => Matches(row, filter));

    public IEnumerable<MemberSettingsRow> Shown => Rows.Where(row => Matches(row, Filter)
        && (Search is not { Length: > 0 } search || row.Profile.DisplayName.Contains(search, StringComparison.OrdinalIgnoreCase)
            || (row.Profile.Username?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false)
            || row.Profile.Id.ToString(System.Globalization.CultureInfo.InvariantCulture) == search));

    /// <summary>"hidden": Discord shows a game the bot doesn't have, the case worth a look.</summary>
    public static bool Matches(MemberSettingsRow row, string filter) => filter switch
    {
        "playing" => row.Settings.Now is not null || row.DiscordGame is not null,
        "hidden" => row.DiscordGame is not null && row.Settings.Now is null,
        "off" => !row.Settings.Play.Share || !row.Settings.Play.UseSteam || !row.Settings.Play.UseDiscord || !row.Settings.SharesStats,
        _ => true
    };
}

public sealed partial class DashboardController
{
    /// <summary>The page's old address, from before it became a Settings tab.</summary>
    [HttpGet("/member-settings/{guildId}")]
    public IActionResult OldMemberSettings(ulong guildId) => RedirectPermanent($"/settings/{guildId}/members{Request.QueryString}");

    [HttpGet("/settings/{guildId}/members")]
    public async Task<IActionResult> MemberSettings(ulong guildId, string? filter, string? q, [FromServices] IConfiguration configuration)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild)
            return await ActivityForbiddenAsync(guildId);
        RememberServer(guildId);
        ViewData["NavGuildName"] = guild.Name;
        var cancel = HttpContext.RequestAborted;
        var (members, _) = await memberDirectory.GetMembersAsync(guildId, cancel);
        var people = members.Values.Where(member => member.InServer && !member.IsBot).ToArray();
        var settings = (await sender.Send(new GetMemberSettingsQuery(guildId, people.Select(member => member.Id).ToArray()), cancel)).Value
            .ToDictionary(item => item.UserId);
        var rows = people.Select(member =>
            {
                var user = guild.GetUser(member.Id);
                var shows = user?.Activities?.Select(activity => activity.Type == ActivityType.CustomStatus
                    ? null : $"{activity.Type}: {activity.Name}").OfType<string>().ToArray() ?? [];
                return new MemberSettingsRow(member, settings[member.Id], shows, LivePresenceWatcher.Playing(user)?.Name);
            })
            .OrderBy(row => Memberships.Of(HttpContext)?.Rank(row.Profile.Id) ?? 1)
            .ThenBy(row => row.Profile.DisplayName, StringComparer.CurrentCultureIgnoreCase).ToArray();
        var banner = TempData["MemberSettingsMessage"] is string message ? new BannerModel(TempData["MemberSettingsKind"] as string ?? "success", message) : null;
        return View("MemberSettings", new MemberSettingsPage(guildId, guild.Name, rows, BotOwners.Is(User, configuration),
            LivePresenceWatcher.Enabled(configuration), MemberSettingsPage.Filters.Contains(filter) ? filter! : "all", q?.Trim(), banner));
    }

    /// <summary>A bot owner changes what a member shows of their play, and from where.</summary>
    [HttpPost("/member-settings/{guildId}/{userId}/play")]
    public async Task<IActionResult> SetMemberPlay(ulong guildId, ulong userId, bool share, bool steam, bool discordStatus, string? back,
        [FromServices] IConfiguration configuration, [FromServices] ILogger<MemberSettingsPage> logger)
    {
        if (await OwnerOfAsync(guildId, userId, configuration) is not { } guild)
            return StatusCode(StatusCodes.Status403Forbidden);
        var result = await sender.Send(new SetPlaySettingsCommand(userId, share, steam, discordStatus), HttpContext.RequestAborted);
        ulong owner = OwnerId();
        string change = $"play share={share} steam={steam} discord={discordStatus}";
        LogOwnerChange(logger, owner, userId, guildId, change);
        return MemberSettingsDone(guildId, back, result.IsSuccess, Name(guild, userId));
    }

    /// <summary>A bot owner turns a member's game stats sharing on or off (off also deletes the saved stats, as for the member).</summary>
    [HttpPost("/member-settings/{guildId}/{userId}/stats")]
    public async Task<IActionResult> SetMemberStats(ulong guildId, ulong userId, bool share, string? back,
        [FromServices] IConfiguration configuration, [FromServices] ILogger<MemberSettingsPage> logger)
    {
        if (await OwnerOfAsync(guildId, userId, configuration) is not { } guild)
            return StatusCode(StatusCodes.Status403Forbidden);
        var result = await sender.Send(new SetStatsSharingCommand(userId, share, guildId), HttpContext.RequestAborted);
        ulong owner = OwnerId();
        string change = $"stats share={share}";
        LogOwnerChange(logger, owner, userId, guildId, change);
        return MemberSettingsDone(guildId, back, result.IsSuccess, Name(guild, userId));
    }

    /// <summary>The server, when the viewer is one of its administrators, a bot owner, and the member is in it.</summary>
    private async Task<SocketGuild?> OwnerOfAsync(ulong guildId, ulong userId, IConfiguration configuration) =>
        BotOwners.Is(User, configuration) && await GetAdministratorAsync(guildId) is { } guild && guild.GetUser(userId) is not null ? guild : null;

    private ulong OwnerId() => ulong.TryParse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out ulong id) ? id : 0;

    private static string Name(SocketGuild guild, ulong userId) => guild.GetUser(userId)?.DisplayName ?? userId.ToString(System.Globalization.CultureInfo.InvariantCulture);

    private RedirectResult MemberSettingsDone(ulong guildId, string? back, bool ok, string name)
    {
        TempData["MemberSettingsMessage"] = ok ? text["MemberSettings_Saved", name].Value : text["MemberSettings_Failed", name].Value;
        TempData["MemberSettingsKind"] = ok ? "success" : "error";
        return Redirect(back is { Length: > 0 } url && url.StartsWith($"/settings/{guildId}/members", StringComparison.Ordinal) && Url.IsLocalUrl(url)
            ? url : $"/settings/{guildId}/members");
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Bot owner {OwnerId} changed member {UserId}'s settings on server {GuildId}: {Change}")]
    private static partial void LogOwnerChange(ILogger logger, ulong ownerId, ulong userId, ulong guildId, string change);
}
