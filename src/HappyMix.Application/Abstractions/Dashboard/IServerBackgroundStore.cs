using HappyMix.Application.Abstractions.Groups;

namespace HappyMix.Application.Abstractions.Dashboard;

/// <summary>A background that administrators added for everyone's profile.</summary>
public sealed record ServerBackground(Guid Id, string Name);

/// <summary>A server's own backgrounds. A picture never changes under its id, so browsers can keep it.</summary>
public interface IServerBackgroundStore
{
    /// <summary>The oldest first.</summary>
    Task<IReadOnlyList<ServerBackground>> ListAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task<GroupImage?> GetAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);

    Task AddAsync(ulong guildId, ServerBackground background, GroupImage picture, CancellationToken cancellationToken = default);

    /// <summary>False when there is no such background.</summary>
    Task<bool> RenameAsync(ulong guildId, Guid id, string name, CancellationToken cancellationToken = default);

    Task RemoveAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);
}
