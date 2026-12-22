using System.Security.Claims;
using HappyMix.Application.Profiles;
using HappyMix.Bot.Web;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Bot.Preview;

/// <summary>The preview's own page: sign in as any pretend member, and read what HappyMix posted or sent. Missing outside preview.</summary>
[AllowAnonymous]
public sealed class PreviewController(IConfiguration configuration, ISender sender, PreviewOutbox? outbox = null) : Controller
{
    [HttpGet("/preview")]
    public IActionResult Index() => PreviewMode.Enabled(configuration) && outbox is not null
        ? View("~/Views/Preview/Index.cshtml", outbox.All)
        : NotFound();

    /// <summary>A made-up Steam item picture for the inventory page.</summary>
    [HttpGet("/preview/items/{index:int}.svg")]
    public IActionResult ItemPicture(int index) => PreviewMode.Enabled(configuration) && index >= 0 && index < PreviewSteamMarket.Catalog.Length
        ? Content(PreviewSteamMarket.Picture(index), "image/svg+xml")
        : NotFound();

    /// <summary>The new dashboard opens when its files are built (see tools/preview.ps1).</summary>
    private static bool NewSiteBuilt => System.IO.File.Exists(Path.Combine(Directory.GetCurrentDirectory(), "spa", "index.html"));

    [HttpPost("/preview/signin")]
    public async Task<IActionResult> SignIn(ulong userId, string? returnUrl)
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
        return LocalRedirect(Url.IsLocalUrl(returnUrl) ? returnUrl! : NewSiteBuilt ? "/app" : $"/home/{PreviewWorld.GuildId}");
    }
}
