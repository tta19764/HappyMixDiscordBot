using System.Globalization;
using System.Security.Claims;
using Microsoft.Extensions.Configuration;

namespace HappyMix.Api;

/// <summary>Who may use the new site (<c>/app</c> and <c>/api</c>) while pages are still moving to it.</summary>
public enum NewSiteAudience { Off, Owners, Everyone }

/// <summary>Reads <c>Dashboard:NewSite</c> (Off, Owners or Everyone; Off when missing) and the bot's owners.</summary>
public static class NewSiteAccess
{
    public const string Setting = "Dashboard:NewSite";

    public static NewSiteAudience Audience(IConfiguration configuration) => configuration.GetValue(Setting, NewSiteAudience.Off);

    public static bool IsOwner(ClaimsPrincipal user, IConfiguration configuration) => UserId(user) is { } id
        && (configuration.GetSection("Dashboard:OwnerIds").Get<ulong[]>() ?? []).Concat(configuration.GetSection("Logs:OwnerIds").Get<ulong[]>() ?? []).Contains(id);

    public static bool Allows(ClaimsPrincipal user, IConfiguration configuration) => Audience(configuration) switch
    {
        NewSiteAudience.Everyone => true,
        NewSiteAudience.Owners => IsOwner(user, configuration),
        _ => false
    };

    public static ulong? UserId(ClaimsPrincipal user) =>
        ulong.TryParse(user.FindFirst(ClaimTypes.NameIdentifier)?.Value, NumberStyles.None, CultureInfo.InvariantCulture, out ulong id) ? id : null;
}
