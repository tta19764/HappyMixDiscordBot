using System.Globalization;
using HappyMix.Application.Abstractions.Roles;

namespace HappyMix.Application.Roles;

public enum RoleAdviceKind
{
    /// <summary>Everybody has rights only trusted people should have.</summary>
    RiskyEveryone,
    /// <summary>More than half of the people have a role with strong rights.</summary>
    RiskyRole,
    ManyAdministrators,
    /// <summary>Labels and paid roles must only decorate, but this one gives rights.</summary>
    LabelRights,
    /// <summary>The role no longer has the rights of the set it follows.</summary>
    Strays,
    /// <summary>Roles with the same name, the same people or the same strong rights.</summary>
    Repeats,
    /// <summary>Nobody has it and nothing needs it.</summary>
    Unused,
    /// <summary>No rights, color, channels or place of its own in Discord.</summary>
    Empty,
    /// <summary>Roles HappyMix can't change because they are above its own.</summary>
    OutOfReach
}

public enum AdviceLevel { Risk, Tidy, Info }

public enum RepeatReason { Name, People, Rights }

/// <param name="Key">The same advice about the same roles has the same key, so it can be dismissed.</param>
/// <param name="Roles">The one worth keeping comes first.</param>
/// <param name="Rights">The strong rights it is about.</param>
/// <param name="People">How many people it is about.</param>
public sealed record RoleAdvice(string Key, RoleAdviceKind Kind, AdviceLevel Level, IReadOnlyList<ulong> Roles, RepeatReason? Reason, IReadOnlyList<string> Rights, int People,
    bool Dismissed);

/// <summary>Looks for roles that are risky, repeat each other or aren't needed.</summary>
public static class RoleAdvisor
{
    private const int FewAdministrators = 3, FewPeople = 4, SamePeople = 3;

    public static IReadOnlyList<RoleAdvice> Advise(RoleBook book, DateTimeOffset now)
    {
        var census = book.Census;
        var found = new List<RoleAdvice>();
        void Add(RoleAdviceKind kind, AdviceLevel level, IReadOnlyList<ulong> roles, RepeatReason? reason = null, ulong rights = 0, int people = 0)
        {
            string key = $"{kind}:{string.Join('-', roles.Order().Select(id => id.ToString(CultureInfo.InvariantCulture)))}";
            found.Add(new RoleAdvice(key, kind, level, roles, reason, ServerRights.Keys(rights), people, book.Notes.Dismissed.Contains(key)));
        }

        if ((book.Everyone & ServerRights.Strong) is > 0 and var given)
        {
            // Discord lets everybody mention everyone on a new server, so that alone is no alarm.
            Add(RoleAdviceKind.RiskyEveryone, given == RoleBook.Mention ? AdviceLevel.Tidy : AdviceLevel.Risk, [census.GuildId], rights: given, people: book.People.Count);
        }
        var own = census.Roles.Where(role => role.Id != census.GuildId && role.Origin == RoleOrigin.Server).ToArray();
        foreach (var role in own)
        {
            bool label = book.Kind(role) == RoleKind.Shop || book.Notes.Sets.GetValueOrDefault(role.Id) == RolePresets.Display;
            if (label && book.Extra(role) is > 0 and var extra)
                Add(RoleAdviceKind.LabelRights, (extra & ServerRights.Strong) != 0 ? AdviceLevel.Risk : AdviceLevel.Tidy, [role.Id], rights: extra, people: book.Holders(role.Id).Count);
            else if (book.Strays(role))
                Add(RoleAdviceKind.Strays, AdviceLevel.Tidy, [role.Id], people: book.Holders(role.Id).Count);
        }
        // Without the whole member list, who has what is a guess, and nobody should delete a role over a guess.
        if (census.Complete)
        {
            foreach (var role in own)
            {
                int count = book.Holders(role.Id).Count;
                if ((book.Extra(role) & ServerRights.Strong) is > 0 and var strong && count >= FewPeople && count * 2 > book.People.Count)
                    Add(RoleAdviceKind.RiskyRole, AdviceLevel.Risk, [role.Id], rights: strong, people: count);
            }
            var administrators = book.People.Count(person => person.Id != census.OwnerId && (book.RightsOf(person.Id) & ServerRights.Administrator) != 0);
            if (administrators > Math.Max(FewAdministrators, book.People.Count / 5))
                Add(RoleAdviceKind.ManyAdministrators, AdviceLevel.Risk, own.Where(role => (role.Rights & ServerRights.Administrator) != 0).Select(role => role.Id).ToArray(), people: administrators);

            // Roles a feature made have a reason to be there, and so do lines between roles.
            var free = own.Where(role => !book.Uses[role.Id].Any() && book.Kind(role) is not (RoleKind.Separator or RoleKind.Personal)).ToArray();
            var unused = own.Where(role => !book.Uses[role.Id].Any() && book.Kind(role) != RoleKind.Separator && !book.HasHolders(role.Id) && role.CreatedAt < now.AddDays(-1))
                .Select(role => role.Id).ToHashSet();
            var told = new HashSet<ulong>(unused);
            void Repeats<TKey>(RepeatReason reason, IEnumerable<IGrouping<TKey, GuildRole>> groups)
            {
                foreach (var group in groups.Select(group => group.ToArray()).Where(group => group.Length > 1).ToArray())
                {
                    Add(RoleAdviceKind.Repeats, AdviceLevel.Tidy, group.Select(role => role.Id).ToArray(), reason, book.Extra(group[0]) & ServerRights.Strong,
                        group.SelectMany(role => book.Holders(role.Id)).DistinctBy(person => person.Id).Count());
                    told.UnionWith(group.Select(role => role.Id));
                }
            }
            GuildRole[] Left() => free.Where(role => !told.Contains(role.Id)).ToArray();
            Repeats(RepeatReason.Name, Left().GroupBy(role => RoleBook.NameKey(role.Name)));
            Repeats(RepeatReason.People, Left().Where(role => book.Holders(role.Id).Count >= SamePeople)
                .GroupBy(role => (book.Extra(role), string.Join('-', book.Holders(role.Id).Select(person => person.Id).Order()))));
            Repeats(RepeatReason.Rights, Left().Where(role => (book.Extra(role) & ServerRights.Strong) != 0).GroupBy(book.Extra));

            foreach (var role in own.Where(role => unused.Contains(role.Id)))
                Add(RoleAdviceKind.Unused, AdviceLevel.Tidy, [role.Id]);
            foreach (var role in Left().Where(role => role is { Color: null, Hoisted: false, Mentionable: false, Channels: 0 } && book.Extra(role) == 0 && book.HasHolders(role.Id)))
                Add(RoleAdviceKind.Empty, AdviceLevel.Info, [role.Id], people: book.Holders(role.Id).Count);
        }
        if (own.Where(role => book.Block(role, census.OwnerId) == RoleBlock.AboveBot).Select(role => role.Id).ToArray() is { Length: > 0 } above)
            Add(RoleAdviceKind.OutOfReach, AdviceLevel.Info, above);
        return found.OrderBy(item => item.Level).ThenBy(item => item.Kind).ToArray();
    }
}
