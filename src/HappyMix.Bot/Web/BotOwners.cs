using System.Globalization;
using System.Security.Claims;

namespace HappyMix.Bot.Web;

/// <summary>
/// The bot's owners: Discord user ids in <c>Dashboard:OwnerIds</c> (env <c>Dashboard__OwnerIds__0=…</c>), plus the older
/// <c>Logs:OwnerIds</c>. Owners may change other members' personal settings and see bot-wide logs.
/// </summary>
public static class BotOwners
{
    public static IReadOnlySet<ulong> Ids(IConfiguration configuration) =>
        (configuration.GetSection("Dashboard:OwnerIds").Get<ulong[]>() ?? []).Concat(configuration.GetSection("Logs:OwnerIds").Get<ulong[]>() ?? []).ToHashSet();

    public static bool Is(ClaimsPrincipal user, IConfiguration configuration) =>
        ulong.TryParse(user.FindFirst(ClaimTypes.NameIdentifier)?.Value, NumberStyles.None, CultureInfo.InvariantCulture, out ulong id)
        && Ids(configuration).Contains(id);
}
