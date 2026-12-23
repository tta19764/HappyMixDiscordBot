using HappyMix.Application.Abstractions.Roles;

namespace HappyMix.Application.Roles;

/// <summary>How to give someone exactly the chosen rights.</summary>
/// <param name="Remove">Roles that go, because they give a right that wasn't chosen.</param>
/// <param name="Add">Roles of the server that fit exactly: the one a copy came from, or another with just these rights.</param>
/// <param name="Own">What a role made by HappyMix has to hold; null when none is needed.</param>
/// <param name="Base">The role it takes the place of, with its look and channels; null when it only adds rights.</param>
/// <param name="Shared">A role HappyMix already made that is the same, so no other one is needed.</param>
/// <param name="Stuck">Rights that can't be taken here: everybody has them, or they come from a role out of reach.</param>
/// <param name="Lacking">Rights HappyMix doesn't have itself and so can't give.</param>
/// <param name="Closed">Roles that go together with their own channel rules, which nothing replaces.</param>
public sealed record RightsPlan(IReadOnlyList<ulong> Remove, IReadOnlyList<ulong> Add, ulong? Own, ulong? Base, ulong? Shared, ulong Stuck, ulong Lacking, IReadOnlyList<ulong> Closed);

public static class RightsPlanner
{
    /// <summary>
    /// Discord gives rights only through roles, and no role can take one away. So a role that brings a right that wasn't chosen goes,
    /// and what is missing then comes from, in this order: a role of the server with just these rights, a copy that HappyMix made
    /// for somebody else, or a new copy. Everybody who lost the same right of the same role shares one copy.
    /// </summary>
    public static RightsPlan Plan(RoleBook book, RoleHolder member, ulong wanted, ulong adminId)
    {
        ulong? own = book.Notes.Personal.TryGetValue(member.Id, out ulong personal) ? personal : null;
        bool administrator = (wanted & ServerRights.Administrator) != 0;
        wanted = administrator ? ServerRights.Known : wanted & ServerRights.Known;
        ulong stuck = book.Everyone & ServerRights.Known & ~wanted, kept = book.Everyone;
        List<ulong> remove = [], add = [];
        List<GuildRole> taken = [];
        var held = member.Roles.Where(id => id != own).Select(book.Role).OfType<GuildRole>().ToArray();
        foreach (var role in held)
        {
            ulong unwanted = book.Extra(role) & ~wanted;
            if (unwanted != 0 && book.CanGive(role, adminId) && !book.Rented(member.Id, role.Id))
            {
                remove.Add(role.Id);
                taken.Add(role);
                continue;
            }
            stuck |= unwanted;
            kept |= role.Rights;
        }
        // The copy they have now stands for a role. That one comes back when all its rights are chosen again.
        if (own is { } copy && member.Roles.Contains(copy) && book.Original(copy) is { } original && book.CanGive(original, adminId) && !held.Contains(original))
        {
            if ((book.Extra(original) & ~wanted) == 0)
            {
                add.Add(original.Id);
                kept |= original.Rights;
            }
            else
                taken.Add(original);
        }

        ulong missing = (kept & ServerRights.Administrator) != 0 ? 0 : administrator ? ServerRights.Administrator : wanted & ~kept;
        var based = taken.MaxBy(role => role.Position);
        ulong[] Closed(GuildRole? replaced) => taken.Where(role => role.Channels > 0 && role != replaced).Select(role => role.Id).ToArray();
        if (missing == 0 && based is not { Channels: > 0 })
            return new RightsPlan(remove, add, null, null, null, stuck, 0, Closed(null));
        // Permissions the page doesn't know go along with the copy.
        ulong rights = missing | (based is null ? 0 : book.Extra(based) & wanted | based.Rights & ~ServerRights.Known & book.BotRights);
        ulong lacking = rights & ServerRights.Known & ~book.BotRights;
        if (based is not { Channels: > 0 } && book.Census.Roles.FirstOrDefault(role => Fits(book, role, rights, adminId) && !remove.Contains(role.Id)) is { } same)
            return new RightsPlan(remove, [.. add, same.Id], null, null, null, stuck, 0, Closed(null));
        var shared = book.Made.FirstOrDefault(role => role.Rights == rights && book.Notes.Copies.GetValueOrDefault(role.Id) == (based?.Id ?? 0) && book.Block(role, adminId) is null);
        return new RightsPlan(remove, add, rights, based?.Id, shared?.Id, stuck, lacking, Closed(based));
    }

    /// <summary>Whether an ordinary role gives exactly these rights and nothing depends on it.</summary>
    private static bool Fits(RoleBook book, GuildRole role, ulong rights, ulong adminId) => role.Channels == 0 && book.CanGive(role, adminId) && !book.Uses[role.Id].Any()
        && book.Kind(role) is not (RoleKind.Personal or RoleKind.Separator) && (role.Rights & ~book.Everyone) == (rights & ~book.Everyone);
}
