using System.Security.Claims;
using HappyMix.Api;
using HappyMix.Application.Profiles;
using HappyMix.Bot.Web;
using MediatR;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Preview;

/// <summary>The preview's own page: sign in as any pretend member, and read what HappyMix posted or sent. Missing outside preview.</summary>
[AllowAnonymous]
[ApiExplorerSettings(IgnoreApi = true)]
public sealed class PreviewController(IConfiguration configuration, ISender sender, IAntiforgery antiforgery, PreviewOutbox? outbox = null, PreviewWorld? world = null) : ControllerBase
{
    [HttpGet("/preview")]
    public IActionResult Index(string? returnUrl)
    {
        if (!PreviewMode.Enabled(configuration) || outbox is null)
            return NotFound();
        var tokens = antiforgery.GetAndStoreTokens(HttpContext);
        return Content(PreviewPage.Render(outbox.All, SiteUser.Id(User), returnUrl, (tokens.FormFieldName, tokens.RequestToken!)), "text/html; charset=utf-8");
    }

    /// <summary>A made-up Steam item picture for the inventory page.</summary>
    [HttpGet("/preview/items/{index:int}.svg")]
    public IActionResult ItemPicture(int index) => PreviewMode.Enabled(configuration) && index >= 0 && index < PreviewSteamMarket.Catalog.Length
        ? Content(PreviewSteamMarket.Picture(index), "image/svg+xml")
        : NotFound();

    /// <summary>Puts someone in a voice channel; without a channel, out of voice.</summary>
    [HttpPost("/preview/voice")]
    public async Task<IActionResult> Move([FromForm] ulong userId, [FromForm] ulong? channelId)
    {
        if (!PreviewMode.Enabled(configuration) || world is null || PreviewWorld.People.All(person => person.Id != userId))
            return NotFound();
        await world.MoveAsync(userId, channelId);
        return NoContent();
    }

    [HttpPost("/preview/signin")]
    public async Task<IActionResult> SignIn([FromForm] ulong userId, [FromForm] string? returnUrl)
    {
        if (!PreviewMode.Enabled(configuration) || PreviewWorld.People.All(person => person.Id != userId))
            return NotFound();
        var user = PreviewWorld.User(userId);
        var identity = new ClaimsIdentity(CookieAuthenticationDefaults.AuthenticationScheme);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, PreviewWorld.Id(userId)));
        var saved = await sender.Send(new SaveDiscordProfileCommand(userId, (string)user["username"]!, (string?)user["global_name"], null, null, true),
            HttpContext.RequestAborted);
        if (saved.IsSuccess)
            DiscordProfileClaims.Apply(identity, saved.Value);
        await HttpContext.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity),
            new AuthenticationProperties { IsPersistent = true });
        return LocalRedirect(Url.IsLocalUrl(returnUrl) ? returnUrl! : SitePages.Path);
    }
}
