using System.Globalization;
using HappyMix.Api;
using HappyMix.Application.Abstractions.Profiles;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Localization;

namespace HappyMix.Bot.Web;

/// <summary>
/// The page the phone app opens to sign in. It always asks, even someone who is signed in: otherwise any app on the phone
/// could open it and get in unnoticed.
/// </summary>
[Authorize]
[CheckAntiforgery]
[ApiExplorerSettings(IgnoreApi = true)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class PhoneSignInController(IStringLocalizer<DashboardResources> text, IAntiforgery antiforgery, PhoneSignIns signIns, IUserProfileStore profiles) : ControllerBase
{
    /// <summary>The address the phone opens the app for.</summary>
    private const string AppAddress = "happymix://signed-in";

    [HttpGet("/phone/sign-in")]
    public async Task<IActionResult> Ask(string? challenge, string? state)
    {
        if (!IsValid(challenge, state) || SiteUser.Id(User) is not { } userId)
            return BadRequest();
        var tokens = antiforgery.GetAndStoreTokens(HttpContext);
        string name = (await profiles.GetAsync(userId))?.Name ?? userId.ToString(CultureInfo.InvariantCulture);
        Response.Headers.XFrameOptions = "DENY";
        return Content(LoginPage.RenderPhone(text, name, challenge!, state!, Request.Cookies["hm_theme"], (tokens.FormFieldName, tokens.RequestToken!)), "text/html; charset=utf-8");
    }

    [HttpPost("/phone/sign-in")]
    public IActionResult Allow([FromForm] string? challenge, [FromForm] string? state) =>
        !IsValid(challenge, state) || SiteUser.Id(User) is not { } userId ? BadRequest()
            : Redirect(QueryHelpers.AddQueryString(AppAddress, new Dictionary<string, string?> { ["code"] = signIns.CreateCode(userId, challenge!), ["state"] = state }));

    private static bool IsValid(string? challenge, string? state) => PhoneSignIns.IsChallenge(challenge) && PhoneSignIns.IsChallenge(state);
}
