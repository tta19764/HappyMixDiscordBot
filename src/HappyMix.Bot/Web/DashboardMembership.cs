using HappyMix.Application.Activity;
using HappyMix.Bot.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace HappyMix.Bot.Web;

/// <summary>
/// The server's regulars for the page being drawn: loaded once per request for any dashboard page about a server, so
/// pictures can mark regulars and lists can put them first (<see cref="Membership.Order"/>).
/// </summary>
public static class Memberships
{
    private const string Key = "hm-membership";

    public static Membership? Of(HttpContext context) => context.Items[Key] as Membership;

    internal static void Set(HttpContext context, Membership membership) => context.Items[Key] = membership;
}

public sealed partial class DashboardController
{
    public override async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        if (User.Identity?.IsAuthenticated == true && context.RouteData.Values.TryGetValue("guildId", out var value)
            && ulong.TryParse(value?.ToString(), out ulong guildId) && discord.GetGuild(guildId) is not null)
        {
            var result = await sender.Send(new GetMembershipQuery(guildId), HttpContext.RequestAborted);
            if (result.IsSuccess)
                Memberships.Set(HttpContext, result.Value);
        }
        await next();
    }

    /// <summary>The regulars' settings from Settings → Members.</summary>
    [HttpPost("/settings/{guildId}/membership")]
    public async Task<IActionResult> SaveMembershipSettings(ulong guildId, bool leaderboardRegularsOnly, bool regularsFirst)
    {
        if (await GetAdministratorAsync(guildId) is null)
            return StatusCode(StatusCodes.Status403Forbidden);
        await sender.Send(new SaveMembershipSettingsCommand(guildId, leaderboardRegularsOnly, regularsFirst), HttpContext.RequestAborted);
        TempData["MemberSettingsMessage"] = text["Membership_Saved"].Value;
        TempData["MemberSettingsKind"] = "success";
        return Redirect($"/settings/{guildId}/members");
    }

    /// <summary>An administrator marks a member as a regular, or not; back to the page they came from.</summary>
    [HttpPost("/members/{guildId}/{userId}/regular")]
    public async Task<IActionResult> SetRegular(ulong guildId, ulong userId, bool regular, string? back)
    {
        if (await GetAdministratorAsync(guildId) is not { } guild || await GetDiscordMemberAsync(guildId) is not { } admin)
            return StatusCode(StatusCodes.Status403Forbidden);
        var user = guild.GetUser(userId);
        if (user is null || user.IsBot)
            return NotFound();
        bool changed = (await sender.Send(new SetRegularCommand(guildId, userId, regular, admin.Id), HttpContext.RequestAborted)).Value;
        string fallback = $"/newcomers/{guildId}?view={(regular ? "regulars" : "members")}";
        string? from = back ?? Request.Headers.Referer.ToString();
        string target = Uri.TryCreate(from, UriKind.RelativeOrAbsolute, out var uri)
            && (uri.IsAbsoluteUri ? uri.PathAndQuery : from) is { } local && local.StartsWith('/') && !local.StartsWith("//", StringComparison.Ordinal)
            && (!uri.IsAbsoluteUri || uri.Host == Request.Host.Host) ? local : fallback;
        // The Membership page shows the result; elsewhere the card simply shows the new state.
        if (target.StartsWith($"/newcomers/{guildId}", StringComparison.Ordinal))
            NewcomerResult(changed
                ? (text[regular ? "Membership_MadeRegular" : "Membership_NoLongerRegular", user.DisplayName].Value, "success")
                : (text[regular ? "Membership_CantRegular" : "Membership_NotRegular", user.DisplayName].Value, "warning"));
        return Redirect(target);
    }
}
