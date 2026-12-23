using HappyMix.Application.Abstractions.Roles;

namespace HappyMix.Application.Roles;

/// <summary>How to give someone exactly the chosen rights.</summary>
/// <param name="Remove">Roles that go, because they give a right that wasn't chosen.</param>
/// <param name="Own">What the member's own role has to hold; 0 when they need none.</param>
/// <param name="Stuck">Rights that can't be taken here: everybody has them, or they come from a role out of reach.</param>
/// <param name="Lacking">Rights HappyMix doesn't have itself and so can't give.</param>
public sealed record RightsPlan(IReadOnlyList<ulong> Remove, ulong Own, ulong Stuck, ulong Lacking);

public static class RightsPlanner
{
    /// <summary>
    /// Discord gives rights only through roles. A role goes when it brings a right that wasn't chosen; what is missing then
    /// comes from a role that only this member has.
    /// </summary>
    public static RightsPlan Plan(RoleBook book, RoleHolder member, ulong wanted, ulong adminId)
    {
        ulong? own = book.Notes.Personal.TryGetValue(member.Id, out ulong personal) ? personal : null;
        bool administrator = (wanted & ServerRights.Administrator) != 0;
        wanted = administrator ? ServerRights.Known : wanted & ServerRights.Known;
        ulong stuck = book.Everyone & ServerRights.Known & ~wanted, kept = book.Everyone;
        var remove = new List<ulong>();
        foreach (var role in member.Roles.Where(id => id != own).Select(book.Role).OfType<GuildRole>())
        {
            ulong unwanted = book.Extra(role) & ~wanted;
            if (unwanted != 0 && book.CanGive(role, adminId) && !book.Rented(member.Id, role.Id))
            {
                remove.Add(role.Id);
                continue;
            }
            stuck |= unwanted;
            kept |= role.Rights;
        }
        ulong missing = (kept & ServerRights.Administrator) != 0 ? 0 : administrator ? ServerRights.Administrator : wanted & ~kept;
        return new RightsPlan(remove, missing, stuck, missing & ~book.BotRights);
    }
}
