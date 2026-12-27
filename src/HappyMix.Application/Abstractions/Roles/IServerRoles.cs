namespace HappyMix.Application.Abstractions.Roles;

/// <summary>Who made a role: people on the server, Discord for boosters, or an app that manages it.</summary>
public enum RoleOrigin { Server, Booster, App }

/// <param name="Color">Like #a1b2c3; null without one.</param>
/// <param name="Rights">Discord's permission bits.</param>
/// <param name="Hoisted">Its members are listed separately in Discord.</param>
/// <param name="Channels">In how many channels it has rules of its own.</param>
public sealed record GuildRole(ulong Id, string Name, string? Color, int Position, ulong Rights, bool Hoisted, bool Mentionable, RoleOrigin Origin, int Channels,
    DateTimeOffset CreatedAt);

/// <param name="Roles">Without @everyone.</param>
public sealed record RoleHolder(ulong Id, string Name, bool IsBot, IReadOnlyCollection<ulong> Roles);

/// <summary>Every role of a server and who has it.</summary>
/// <param name="Roles">Highest first; @everyone, whose id is the server's, comes last.</param>
/// <param name="Complete">False when Discord didn't give the whole member list.</param>
public sealed record RoleCensus(ulong GuildId, ulong OwnerId, ulong BotId, IReadOnlyList<GuildRole> Roles, IReadOnlyList<RoleHolder> Members, bool Complete);

public sealed record RoleDraft(string Name, string? Color, bool Hoisted, bool Mentionable, ulong Rights);

public sealed record RoleChange(ulong UserId, IReadOnlyCollection<ulong> Add, IReadOnlyCollection<ulong> Remove);

/// <summary>Discord refused a change of roles.</summary>
public sealed class ServerRoleException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>Reads and changes a server's Discord roles. The bot implements it; the rules are checked before it is called.</summary>
public interface IServerRoles
{
    /// <summary>Null when HappyMix isn't in the server.</summary>
    /// <param name="fresh">Asks Discord for the members again; used before a change.</param>
    Task<RoleCensus?> ReadAsync(ulong guildId, bool fresh = false, CancellationToken cancellationToken = default);

    Task<ulong> CreateAsync(ulong guildId, ulong adminId, RoleDraft role, CancellationToken cancellationToken = default);

    /// <summary>
    /// Makes a role that stands in for another: right below it, with the same rules in channels. What <paramref name="without"/> names isn't allowed
    /// by those rules either. When a step is refused nothing is left behind.
    /// </summary>
    Task<ulong> CreateCopyAsync(ulong guildId, ulong adminId, GuildRole original, RoleDraft role, ulong without, CancellationToken cancellationToken = default);

    /// <summary>Moves a role right below another one that is higher now.</summary>
    Task MoveBelowAsync(ulong guildId, ulong adminId, ulong roleId, ulong upperId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Puts the roles in another order with one request and changes nothing else. Returns the order Discord has afterwards, or null when nothing was done
    /// because the roles don't stand as in <paramref name="before"/> any more.
    /// </summary>
    /// <param name="before">Every role but @everyone, highest first.</param>
    /// <param name="order">The same roles; those at or above HappyMix's highest one stay where they are.</param>
    Task<IReadOnlyList<ulong>?> ReorderAsync(ulong guildId, ulong adminId, IReadOnlyList<ulong> before, IReadOnlyList<ulong> order, CancellationToken cancellationToken = default);

    /// <summary>Sends only what is different from <paramref name="before"/>.</summary>
    Task UpdateAsync(ulong guildId, ulong adminId, GuildRole before, RoleDraft role, CancellationToken cancellationToken = default);

    /// <summary>A role that is gone already is fine.</summary>
    Task DeleteAsync(ulong guildId, ulong adminId, ulong roleId, CancellationToken cancellationToken = default);

    /// <summary>Gives roles first, then takes them. Returns the people Discord refused to change.</summary>
    Task<IReadOnlyList<ulong>> ChangeMembersAsync(ulong guildId, ulong adminId, IReadOnlyCollection<RoleChange> changes, CancellationToken cancellationToken = default);
}
