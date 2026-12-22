using System.Globalization;
using System.Security.Claims;
using Microsoft.Extensions.Configuration;

namespace HappyMix.Api;

/// <summary>The person signed in to the site.</summary>
public static class SiteUser
{
    /// <summary>Their Discord id.</summary>
    public static ulong? Id(ClaimsPrincipal user) =>
        ulong.TryParse(user.FindFirst(ClaimTypes.NameIdentifier)?.Value, NumberStyles.None, CultureInfo.InvariantCulture, out ulong id) ? id : null;

    /// <summary>
    /// Whether they are one of the bot's owners: Discord user ids in <c>Dashboard:OwnerIds</c> (env
    /// <c>Dashboard__OwnerIds__0=…</c>), plus the older <c>Logs:OwnerIds</c>.
    /// </summary>
    public static bool IsOwner(ClaimsPrincipal user, IConfiguration configuration) => Id(user) is { } id
        && (configuration.GetSection("Dashboard:OwnerIds").Get<ulong[]>() ?? []).Concat(configuration.GetSection("Logs:OwnerIds").Get<ulong[]>() ?? []).Contains(id);
}
