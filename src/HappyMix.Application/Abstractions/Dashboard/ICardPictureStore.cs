using HappyMix.Application.Abstractions.Groups;

namespace HappyMix.Application.Abstractions.Dashboard;

/// <summary>Pictures members put on top of their mini profile, one per server.</summary>
public interface ICardPictureStore
{
    /// <summary>When the member last changed it; null without one.</summary>
    Task<DateTimeOffset?> StampAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>When each member who has one last changed it.</summary>
    Task<IReadOnlyDictionary<ulong, DateTimeOffset>> StampsAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task<GroupImage?> GetAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    /// <summary>Saves the picture, or removes it when null.</summary>
    Task SetAsync(ulong guildId, ulong userId, GroupImage? picture, CancellationToken cancellationToken = default);
}
