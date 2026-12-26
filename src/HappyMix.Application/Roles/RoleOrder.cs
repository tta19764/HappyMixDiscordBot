using HappyMix.Application.Abstractions.Roles;

namespace HappyMix.Application.Roles;

/// <summary>Why a role stays at its place in Discord's list.</summary>
public enum RoleLock { NoRight, BotRole, AboveBot, AboveYou }

/// <summary>Two roles that can't change places, because somebody would get or lose power over others.</summary>
/// <param name="Higher">The one that is higher now.</param>
public sealed record RoleClash(ulong Higher, ulong Lower);

/// <summary>Whether an order of roles leaves everybody's rights as they are.</summary>
/// <param name="Clashes">What is in the way, highest first; at most <see cref="RoleOrder.MaxClashes"/>.</param>
/// <param name="Under">Set when Discord didn't give the whole member list and that is why it isn't allowed: only roles below this one can be moved then.</param>
public sealed record RoleOrderCheck(bool Allowed, IReadOnlyList<RoleClash> Clashes, ulong? Under);

/// <summary>
/// The order of a server's roles. It changes no permissions and no channels, but Discord lets somebody act only on people and roles that stand below
/// their own highest role, so an order is fine only when nobody's reach changes.
/// </summary>
public static class RoleOrder
{
    public const int MaxClashes = 10;

    /// <summary>Kicking, banning, renaming and timing out.</summary>
    private const ulong ActOnMembers = 1UL << 1 | 1UL << 2 | 1UL << 27 | 1UL << 40, Reach = ServerRights.Administrator | ServerRights.ManageRoles | ActOnMembers;

    /// <summary>What moving roles can change for one member: their highest role in both orders. The server's id stands for no role.</summary>
    private readonly record struct Standing(ulong Now, ulong Then, ulong Rights);

    /// <param name="order">Every role but @everyone, highest first.</param>
    public static RoleOrderCheck Check(RoleBook book, IReadOnlyList<ulong> order)
    {
        var census = book.Census;
        var now = Ranks([.. census.Roles.Where(role => role.Id != census.GuildId).Select(role => role.Id)]);
        var then = Ranks(order);
        ulong? under = census.Complete ? null : census.Roles.LastOrDefault(role => (role.Rights & Reach) != 0)?.Id;
        var clashes = (census.Complete ? Found(book, now, then) : under is { } limit ? Crossed(now, then, limit) : []).Distinct().OrderByDescending(clash => now[clash.Higher])
            .ThenByDescending(clash => now[clash.Lower]).Take(MaxClashes).ToArray();
        return new RoleOrderCheck(clashes.Length == 0, clashes, clashes.Length == 0 ? null : under);
    }

    /// <summary>Everybody with a right that depends on the order is compared with every member and every role, before and after.</summary>
    private static IEnumerable<RoleClash> Found(RoleBook book, Dictionary<ulong, int> now, Dictionary<ulong, int> then)
    {
        ulong server = book.Census.GuildId;
        // Nothing holds the owner back and nobody can act on them, whatever the order is.
        var members = book.Census.Members.Where(member => member.Id != book.Census.OwnerId)
            .Select(member => new Standing(Top(member, now), Top(member, then), book.RightsOf(member.Id) & Reach)).ToHashSet();
        var targets = members.Select(member => member with { Rights = 0 }).ToHashSet();
        // An administrator has every right, but still acts only on those below. That nobody can time them out needs no exception here: whoever passes them
        // passes out of what they manage too.
        foreach (var actor in members.Where(member => member.Rights != 0))
        {
            if ((actor.Rights & ActOnMembers) != 0)
                foreach (var target in targets)
                {
                    bool could = Rank(now, actor.Now) > Rank(now, target.Now), can = Rank(then, actor.Then) > Rank(then, target.Then);
                    if (could != can)
                        yield return could ? new RoleClash(actor.Now, target.Then) : new RoleClash(target.Now, actor.Then);
                }
            if ((actor.Rights & ServerRights.ManageRoles) != 0)
                foreach (ulong role in now.Keys)
                {
                    bool could = Rank(now, actor.Now) > now[role], can = Rank(then, actor.Then) > then[role];
                    if (could != can)
                        yield return could ? new RoleClash(actor.Now, role) : new RoleClash(role, actor.Then);
                }
        }

        ulong Top(RoleHolder member, Dictionary<ulong, int> ranks) => member.Roles.Where(ranks.ContainsKey).DefaultIfEmpty(server).MaxBy(role => Rank(ranks, role));
    }

    /// <summary>
    /// Without the whole member list anybody may have any roles together. Whoever has power stands at the lowest role with it or higher, so only what is
    /// below that role is sure to change nothing.
    /// </summary>
    private static IEnumerable<RoleClash> Crossed(Dictionary<ulong, int> now, Dictionary<ulong, int> then, ulong limit) =>
        from higher in now where higher.Value >= Rank(now, limit) from lower in now where lower.Value < higher.Value && then[lower.Key] > then[higher.Key] select new RoleClash(higher.Key, lower.Key);

    /// <summary>Higher is more; @everyone, which isn't in the list, is below all.</summary>
    private static Dictionary<ulong, int> Ranks(IReadOnlyList<ulong> order) => order.Select((id, index) => (id, rank: order.Count - index)).ToDictionary(item => item.id, item => item.rank);

    private static int Rank(Dictionary<ulong, int> ranks, ulong role) => ranks.GetValueOrDefault(role);

    /// <summary>The order with one role right below another one, the rest as it was. A role that already stands higher stays.</summary>
    /// <param name="order">Highest first. When <paramref name="upper"/> isn't in it, that one stands above all of them.</param>
    public static IReadOnlyList<ulong> Below(IReadOnlyList<ulong> order, ulong role, ulong upper)
    {
        int above = order.ToList().IndexOf(upper), from = order.ToList().IndexOf(role);
        if (from <= above)
            return order;
        var next = order.Where(id => id != role).ToList();
        next.Insert(above + 1, role);
        return next;
    }

    /// <summary>
    /// The positions that put roles in an order, without those that stay. They take each other's places; when some share one, Discord puts the lower id
    /// higher, and a role moves up only where that gives another order. Null when there is no room below <paramref name="limit"/>.
    /// </summary>
    /// <param name="roles">The roles below the limit with their positions now.</param>
    /// <param name="order">The same roles, highest first.</param>
    /// <param name="limit">The position of HappyMix's highest role; nothing may reach it.</param>
    public static IReadOnlyDictionary<ulong, int>? Places(IReadOnlyDictionary<ulong, int> roles, IReadOnlyList<ulong> order, int limit)
    {
        ulong[] upward = [.. order.Reverse()];
        int[] places = [.. roles.Values.Order()];
        for (int index = 0; index < places.Length; index++)
            places[index] = Math.Max(places[index], index == 0 ? 1 : places[index - 1] + Step(index));
        for (int index = places.Length - 1; index >= 0; index--)
            places[index] = Math.Min(places[index], index == places.Length - 1 ? limit - 1 : places[index + 1] - Step(index + 1));
        return places.Length > 0 && places[0] < 1 ? null : upward.Select((id, index) => (id, place: places[index])).Where(item => roles[item.id] != item.place).ToDictionary(item => item.id, item => item.place);

        int Step(int index) => upward[index] < upward[index - 1] ? 0 : 1;
    }
}
