using HappyMix.Bot.Preview;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Localization;

namespace HappyMix.Bot.Web;

/// <summary>Signing in with Discord and out again.</summary>
[Authorize]
[CheckAntiforgery]
[ApiExplorerSettings(IgnoreApi = true)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class SignInController(IStringLocalizer<DashboardResources> text, IAntiforgery antiforgery, IConfiguration configuration) : ControllerBase
{
    [AllowAnonymous]
    [HttpGet("/login")]
    public IActionResult Login(string? returnUrl, bool signedOut = false)
    {
        string back = Local(returnUrl);
        if (User.Identity?.IsAuthenticated == true)
            return LocalRedirect(back);
        var tokens = antiforgery.GetAndStoreTokens(HttpContext);
        return Content(LoginPage.Render(text, back, signedOut, Request.Cookies["hm_theme"], (tokens.FormFieldName, tokens.RequestToken!)), "text/html; charset=utf-8");
    }

    /// <summary>With "Keep me signed in" the cookie outlives the browser.</summary>
    [AllowAnonymous]
    [HttpPost("/login")]
    public IActionResult LoginWithDiscord([FromForm] string? returnUrl, [FromForm] bool remember = false) => PreviewMode.Enabled(configuration)
        ? Redirect("/preview") : Challenge(new AuthenticationProperties { RedirectUri = Local(returnUrl), IsPersistent = remember }, "Discord");

    /// <summary>
    /// "Sync with Discord": a quick trip through Discord (no prompt for people who already allowed HappyMix) that saves
    /// the latest name, avatar and Steam connection. "Keep me signed in" carries over.
    /// </summary>
    [HttpPost("/account/sync")]
    public async Task<IActionResult> SyncWithDiscord([FromForm] string? returnUrl)
    {
        var current = await HttpContext.AuthenticateAsync();
        return Challenge(new AuthenticationProperties { RedirectUri = Local(returnUrl), IsPersistent = current.Properties?.IsPersistent == true }, "Discord");
    }

    [HttpPost("/logout")]
    public IActionResult Logout([FromForm] string? returnUrl = null) => SignOut(new AuthenticationProperties
    {
        RedirectUri = "/login?signedOut=true" + (Url.IsLocalUrl(returnUrl) ? "&returnUrl=" + Uri.EscapeDataString(returnUrl) : "")
    });

    [AllowAnonymous]
    [HttpGet("/signed-out")]
    public IActionResult SignedOut() => LocalRedirect("/login?signedOut=true");

    /// <summary>The language chosen on the sign-in page.</summary>
    [AllowAnonymous]
    [HttpPost("/language")]
    public IActionResult SetLanguage([FromForm] string? culture, [FromForm] string? returnUrl)
    {
        if (culture is not ("en" or "uk" or "ru"))
            return BadRequest();
        Response.Cookies.Append(CookieRequestCultureProvider.DefaultCookieName, CookieRequestCultureProvider.MakeCookieValue(new RequestCulture(culture)),
            new CookieOptions { Expires = DateTimeOffset.UtcNow.AddYears(1), Secure = Request.IsHttps, HttpOnly = true, SameSite = SameSiteMode.Lax, Path = "/" });
        return LocalRedirect(Local(returnUrl));
    }

    private string Local(string? returnUrl) => Url.IsLocalUrl(returnUrl) ? returnUrl : "/";
}
