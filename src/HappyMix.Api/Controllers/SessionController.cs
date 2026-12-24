using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Notifications;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="CsrfToken">Send it in the <c>RequestVerificationToken</c> header of every request that changes something.</param>
/// <param name="LastServerId">The server opened last on this device.</param>
public sealed record Session(ulong UserId, bool BotOwner, string Language, string CsrfToken, ulong? LastServerId);

public sealed record LanguageChoice([Required, RegularExpression("^(en|uk|ru)$")] string Language);

/// <param name="Code">What the browser brought back to the app.</param>
/// <param name="Verifier">The secret whose hash the app opened the browser with.</param>
public sealed record PhoneCode([Required, StringLength(100)] string Code, [Required, StringLength(200)] string Verifier);

/// <param name="Token">Sent as <c>Authorization: Bearer</c> with every request of the phone app.</param>
public sealed record PhoneToken(string Token);

/// <param name="Available">Whether HappyMix can send notifications at all.</param>
/// <param name="On">Whether this phone gets them.</param>
/// <param name="Choices">What the person wants on their phones.</param>
public sealed record PhonePushState(bool Available, bool On, PushChoices Choices);

/// <param name="Address">The address Firebase gave the app.</param>
/// <param name="Language">What the notifications are written in.</param>
public sealed record PhonePushAddress([Required, StringLength(4096)] string Address, [Required, RegularExpression("^(en|uk|ru)$")] string Language);

/// <summary>A server in the switcher.</summary>
public sealed record ServerSummary(ulong Id, string Name, string? IconUrl, int MemberCount, bool Administrator);

[Route("api/v1")]
public sealed class SessionController(IDashboardDiscord discord, IAntiforgery antiforgery, Microsoft.Extensions.Configuration.IConfiguration configuration, PhoneSignIns phones,
    IPhonePushes pushes, IPhonePushStore pushPhones) : ApiController
{
    internal const string LastServerCookie = "hm_last_server";

    [HttpGet("session", Name = "getSession")]
    public ActionResult<Session> Get() => Current(CultureInfo.CurrentUICulture.TwoLetterISOLanguageName);

    /// <summary>Changes the language for this browser.</summary>
    [HttpPut("session/language", Name = "setLanguage")]
    public ActionResult<Session> SetLanguage(LanguageChoice choice)
    {
        ArgumentNullException.ThrowIfNull(choice);
        Response.Cookies.Append(CookieRequestCultureProvider.DefaultCookieName, CookieRequestCultureProvider.MakeCookieValue(new RequestCulture(choice.Language)),
            new CookieOptions { Expires = DateTimeOffset.UtcNow.AddYears(1), Secure = Request.IsHttps, HttpOnly = true, SameSite = SameSiteMode.Lax, Path = "/" });
        return Current(choice.Language);
    }

    /// <summary>The servers the person shares with HappyMix.</summary>
    [HttpGet("servers", Name = "getServers")]
    public async Task<ActionResult<IReadOnlyList<ServerSummary>>> Servers(CancellationToken cancellationToken) =>
        Ok((await discord.ListServersAsync(UserId, cancellationToken))
            .Select(member => new ServerSummary(member.Server.Id, member.Server.Name, member.Server.IconUrl, member.Server.MemberCount, member.Administrator)).ToArray());

    /// <summary>Swaps the code from the browser for the phone app's token.</summary>
    [AllowAnonymous]
    [HttpPost("phone/sign-in", Name = "signInPhone")]
    public async Task<ActionResult<PhoneToken>> SignInPhone(PhoneCode code, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(code);
        return await phones.ExchangeAsync(code.Code, code.Verifier, cancellationToken) is { } token ? new PhoneToken(token)
            : ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status400BadRequest, "phone-code");
    }

    /// <summary>Signs this phone out.</summary>
    [HttpDelete("phone/sign-in", Name = "signOutPhone")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SignOutPhone(CancellationToken cancellationToken)
    {
        if (PhoneSignIns.TokenOf(Request) is { } token)
            await phones.RemoveAsync(token, cancellationToken);
        return NoContent();
    }

    /// <summary>Whether this phone shows notifications.</summary>
    [HttpGet("phone/push", Name = "getPhonePush")]
    public async Task<ActionResult<PhonePushState>> PhonePush(CancellationToken cancellationToken) =>
        new PhonePushState(pushes.Available, PhoneSignIns.KeyOf(Request) is { } key && await pushPhones.HasAsync(key, cancellationToken),
            await pushPhones.GetChoicesAsync(UserId, cancellationToken));

    /// <summary>Turns notifications on for this phone, or saves its new address or language.</summary>
    [HttpPut("phone/push", Name = "savePhonePush")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SavePhonePush(PhonePushAddress phone, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(phone);
        // A browser has no sign-in to keep the address with.
        if (PhoneSignIns.KeyOf(Request) is not { } key)
            return ApiRulesAttribute.Problem(HttpContext, StatusCodes.Status400BadRequest, "phone-only");
        await pushPhones.SetAsync(key, phone.Address, phone.Language, cancellationToken);
        return NoContent();
    }

    /// <summary>What comes to this person's phones.</summary>
    [HttpPut("phone/push/choices", Name = "savePushChoices")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SavePushChoices(PushChoices choices, CancellationToken cancellationToken)
    {
        await pushPhones.SaveChoicesAsync(UserId, choices, cancellationToken);
        return NoContent();
    }

    /// <summary>Turns notifications off for this phone.</summary>
    [HttpDelete("phone/push", Name = "removePhonePush")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RemovePhonePush(CancellationToken cancellationToken)
    {
        if (PhoneSignIns.KeyOf(Request) is { } key)
            await pushPhones.RemoveAsync(key, cancellationToken);
        return NoContent();
    }

    private Session Current(string language) => new(UserId, SiteUser.IsOwner(User, configuration), language,
        antiforgery.GetAndStoreTokens(HttpContext).RequestToken!,
        ulong.TryParse(Request.Cookies[LastServerCookie], NumberStyles.None, CultureInfo.InvariantCulture, out ulong last) ? last : null);
}
