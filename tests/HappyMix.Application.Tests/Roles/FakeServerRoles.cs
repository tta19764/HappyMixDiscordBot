using HappyMix.Application.Abstractions.Roles;
using HappyMix.Application.Roles;
using static HappyMix.Application.Tests.Api.ApiFixture;

namespace HappyMix.Application.Tests.Roles;

/// <summary>A server's roles kept in memory. The server's owner is <c>Owner</c>; <c>Admin</c> has the second highest role below HappyMix's.</summary>
internal sealed class FakeServerRoles : IServerRoles
{
    public const ulong BotUser = 900, BotRole = 70, Captain = 60, AboveBot = 61, SameName = 64, Head = 66, Moderator = 67;
    public const ulong Kick = 1UL << 1, Ban = 1UL << 2, Administrator = 1UL << 3, ManageRoles = 1UL << 28, Messages = 1UL << 13, View = 1UL << 10;
    private static readonly DateTimeOffset LongAgo = new(2020, 1, 1, 0, 0, 0, TimeSpan.Zero);
    private ulong next = 1000;

    public Dictionary<ulong, GuildRole> Roles { get; } = new[]
    {
        Role(Server, "@everyone", -1, View), Role(BotRole, "HappyMix", 50, Administrator) with { Origin = RoleOrigin.App }, Role(AboveBot, "Above the bot", 60, 0),
        Role(Head, "Head admin", 40, Administrator), Role(Moderator, "Moderator", 20, Kick | Ban | Messages), Role(Captain, "Captain", 10, 0) with { Color = "#ff0000" },
        Role(SameName, "★ captain", 9, 0)
    }.ToDictionary(role => role.Id);

    public Dictionary<ulong, HashSet<ulong>> Has { get; } = new() { [BotUser] = [BotRole], [Member] = [Captain], [Admin] = [Head], [Owner] = [], [Organizer] = [Moderator, SameName] };
    public HashSet<ulong> Refuses { get; } = [];
    public bool Complete { get; set; } = true;
    public ulong OwnerId { get; set; } = Owner;

    public static GuildRole Role(ulong id, string name, int position, ulong rights) => new(id, name, null, position, rights, false, false, RoleOrigin.Server, 0, LongAgo);

    public RoleCensus Census() => new(Server, OwnerId, BotUser, Roles.Values.OrderByDescending(role => role.Position).ThenBy(role => role.Id).ToArray(),
        Has.Select(pair => new RoleHolder(pair.Key, "User " + pair.Key, pair.Key == BotUser, pair.Value.ToArray())).ToArray(), Complete);

    public Task<RoleCensus?> ReadAsync(ulong guildId, bool fresh = false, CancellationToken cancellationToken = default) => Task.FromResult<RoleCensus?>(Census());

    public Task<ulong> CreateAsync(ulong guildId, ulong adminId, RoleDraft role, CancellationToken cancellationToken = default)
    {
        ulong id = next++;
        Roles[id] = Role(id, role.Name, 1, role.Rights) with { Color = role.Color, Hoisted = role.Hoisted, Mentionable = role.Mentionable, CreatedAt = DateTimeOffset.UtcNow };
        return Task.FromResult(id);
    }

    /// <summary>For each copy, the role it was made from and the rights its channel rules may not give.</summary>
    public Dictionary<ulong, (ulong Original, ulong Without)> CopiedChannels { get; } = [];

    public async Task<ulong> CreateCopyAsync(ulong guildId, ulong adminId, GuildRole original, RoleDraft role, ulong without, CancellationToken cancellationToken = default)
    {
        ulong id = await CreateAsync(guildId, adminId, role, cancellationToken);
        Roles[id] = Roles[id] with { Position = original.Position - 1, Channels = original.Channels };
        CopiedChannels[id] = (original.Id, without);
        return id;
    }

    public Task MoveBelowAsync(ulong guildId, ulong adminId, ulong roleId, ulong upperId, CancellationToken cancellationToken = default)
    {
        Roles[roleId] = Roles[roleId] with { Position = Roles[upperId].Position - 1 };
        return Task.CompletedTask;
    }

    /// <summary>Changes the roles between HappyMix's check and Discord's answer.</summary>
    public Action? Meanwhile { get; set; }

    public Task<IReadOnlyList<ulong>?> ReorderAsync(ulong guildId, ulong adminId, IReadOnlyList<ulong> before, IReadOnlyList<ulong> order, CancellationToken cancellationToken = default)
    {
        Meanwhile?.Invoke();
        if (!Order().SequenceEqual(before))
            return Task.FromResult<IReadOnlyList<ulong>?>(null);
        int top = Roles[BotRole].Position;
        var movable = Roles.Values.Where(role => role.Id != Server && role.Position < top).ToDictionary(role => role.Id, role => role.Position);
        foreach (var (id, place) in RoleOrder.Places(movable, order.Skip(order.Count - movable.Count).ToArray(), top)!)
            Roles[id] = Roles[id] with { Position = place };
        return Task.FromResult<IReadOnlyList<ulong>?>(Order());
    }

    public ulong[] Order() => [.. Census().Roles.Where(role => role.Id != Server).Select(role => role.Id)];

    public Task UpdateAsync(ulong guildId, ulong adminId, GuildRole before, RoleDraft role, CancellationToken cancellationToken = default)
    {
        Roles[before.Id] = before with { Name = role.Name, Color = role.Color, Hoisted = role.Hoisted, Mentionable = role.Mentionable, Rights = role.Rights };
        return Task.CompletedTask;
    }

    public Task DeleteAsync(ulong guildId, ulong adminId, ulong roleId, CancellationToken cancellationToken = default)
    {
        Roles.Remove(roleId);
        foreach (var roles in Has.Values)
            roles.Remove(roleId);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<ulong>> ChangeMembersAsync(ulong guildId, ulong adminId, IReadOnlyCollection<RoleChange> changes, CancellationToken cancellationToken = default)
    {
        foreach (var change in changes.Where(change => !Refuses.Contains(change.UserId)))
        {
            Has[change.UserId].UnionWith(change.Add);
            Has[change.UserId].ExceptWith(change.Remove);
        }
        return Task.FromResult<IReadOnlyList<ulong>>(changes.Select(change => change.UserId).Where(Refuses.Contains).ToArray());
    }
}
