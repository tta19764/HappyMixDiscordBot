using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Activity;

/// <summary>
/// When each member was last active, for the clean-up. Linked accounts are one person: each of them has the newest
/// activity of any of them, so nobody loses a second account while they use another.
/// </summary>
public sealed record GetLastActiveQuery(ulong GuildId) : IQuery<IReadOnlyDictionary<ulong, DateTimeOffset>>;

internal sealed class LastActiveHandler(IActivityStore activity, IAccountLinkStore links) : IQueryHandler<GetLastActiveQuery, IReadOnlyDictionary<ulong, DateTimeOffset>>
{
    public async Task<Result<IReadOnlyDictionary<ulong, DateTimeOffset>>> Handle(GetLastActiveQuery query, CancellationToken cancellationToken)
    {
        var seen = (await activity.MembersAsync(query.GuildId, null, cancellationToken)).Where(total => total.LastSeen is not null)
            .ToDictionary(total => total.Id, total => total.LastSeen!.Value);
        foreach (var family in (await links.ListAsync(query.GuildId)).GroupBy(link => link.PrimaryId))
        {
            ulong[] accounts = [family.Key, .. family.Select(link => link.AlternateId)];
            var newest = accounts.Max(id => seen.GetValueOrDefault(id));
            if (newest != default)
                foreach (ulong id in accounts)
                    seen[id] = newest;
        }
        return Result.Success<IReadOnlyDictionary<ulong, DateTimeOffset>>(seen);
    }
}
