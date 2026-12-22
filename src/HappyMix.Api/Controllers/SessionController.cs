using System.ComponentModel.DataAnnotations;
using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.Mvc;

namespace HappyMix.Api.Controllers;

/// <param name="CsrfToken">Send it in the <c>RequestVerificationToken</c> header of every request that changes something.</param>
/// <param name="LastServerId">The server opened last on this device, on the old site too.</param>
public sealed record Session(ulong UserId, bool BotOwner, string Language, string CsrfToken, ulong? LastServerId);

public sealed record LanguageChoice([Required, RegularExpression("^(en|uk|ru)$")] string Language);

/// <summary>A server in the switcher.</summary>
public sealed record ServerSummary(ulong Id, string Name, string? IconUrl, int MemberCount, bool Administrator);

[Route("api/v1")]
public sealed class SessionController(IDashboardDiscord discord, IAntiforgery antiforgery, Microsoft.Extensions.Configuration.IConfiguration configuration) : ApiController
{
    internal const string LastServerCookie = "hm_last_server";

    [HttpGet("session", Name = "getSession")]
    public ActionResult<Session> Get() => Current(CultureInfo.CurrentUICulture.TwoLetterISOLanguageName);

    /// <summary>Changes the language for this browser, on the old pages as well.</summary>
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

    private Session Current(string language) => new(UserId, NewSiteAccess.IsOwner(User, configuration), language,
        antiforgery.GetAndStoreTokens(HttpContext).RequestToken!,
        ulong.TryParse(Request.Cookies[LastServerCookie], NumberStyles.None, CultureInfo.InvariantCulture, out ulong last) ? last : null);
}
