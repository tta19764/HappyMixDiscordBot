namespace HappyMix.Application.Abstractions.Groups;

/// <summary>A group's picture as uploaded (PNG, JPEG or WebP).</summary>
public sealed record GroupImage(string ContentType, byte[] Data, DateTimeOffset UpdatedAt);

/// <summary>Group pictures, set by the people who manage a group.</summary>
public interface IGroupImageStore
{
    /// <summary>When each group of the server last changed its picture, by group; groups without one are absent.</summary>
    Task<IReadOnlyDictionary<Guid, DateTimeOffset>> StampsAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task<GroupImage?> GetAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default);

    /// <summary>Saves the picture, or removes it when <paramref name="image"/> is null.</summary>
    Task SetAsync(ulong guildId, Guid groupId, GroupImage? image, CancellationToken cancellationToken = default);
}
