using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using HappyMix.Api;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Players;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Web;

/// <summary>Signing in with Steam to add an account that is surely one's own. It starts and ends at My games.</summary>
[Authorize]
[ApiExplorerSettings(IgnoreApi = true)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class SteamSignInController(ISender sender, IDashboardDiscord discord) : ControllerBase
{
    private const string StateCookie = "hm_steam_state";

    /// <summary>A one-time state value in a cookie ties Steam's answer to this browser.</summary>
    [HttpGet("/games/{guildId}/steam/signin")]
    public async Task<IActionResult> Start(ulong guildId)
    {
        if (await MemberAsync(guildId) is null)
            return Redirect(SitePages.Path);
        string state = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        Response.Cookies.Append(StateCookie, state, new CookieOptions
        {
            HttpOnly = true, SameSite = SameSiteMode.Lax, Secure = Request.IsHttps, MaxAge = TimeSpan.FromMinutes(10), Path = $"/games/{guildId}"
        });
        string origin = $"{Request.Scheme}://{Request.Host}";
        return Redirect(SteamIds.SignInUrl($"{origin}/games/{guildId}/steam/return?state={state}", origin + "/"));
    }

    [HttpGet("/games/{guildId}/steam/return")]
    public async Task<IActionResult> Return(ulong guildId, string? state)
    {
        if (await MemberAsync(guildId) is not { } userId)
            return Redirect(SitePages.Path);
        string? expected = Request.Cookies[StateCookie];
        Response.Cookies.Delete(StateCookie, new CookieOptions { Path = $"/games/{guildId}" });
        if (expected is null || state is null || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(state)))
            return Accounts(guildId, "failed");
        var response = Request.Query.Where(pair => pair.Key.StartsWith("openid.", StringComparison.Ordinal))
            .ToDictionary(pair => pair.Key, pair => pair.Value.ToString(), StringComparer.Ordinal);
        string returnTo = $"{Request.Scheme}://{Request.Host}/games/{guildId}/steam/return";
        var result = await sender.Send(new VerifySteamCommand(userId, response, returnTo, true), HttpContext.RequestAborted);
        return Accounts(guildId, result.IsSuccess ? "linked" : result.Error.Code switch
        {
            "Players.SteamVerifiedElsewhere" => "taken",
            "Players.SteamTooMany" => "full",
            _ => "failed"
        });
    }

    /// <summary>The accounts of My games, which say how the sign-in went.</summary>
    private RedirectResult Accounts(ulong guildId, string outcome) =>
        Redirect($"{SitePages.Path}/servers/{guildId.ToString(CultureInfo.InvariantCulture)}/my-games/accounts?steam={outcome}");

    private async Task<ulong?> MemberAsync(ulong guildId) => SiteUser.Id(User) is { } userId
        && await discord.FindMemberAsync(guildId, userId, true, HttpContext.RequestAborted) is not null ? userId : null;
}
