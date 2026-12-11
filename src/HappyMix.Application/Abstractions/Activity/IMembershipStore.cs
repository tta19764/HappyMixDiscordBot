namespace HappyMix.Application.Abstractions.Activity;

/// <summary>How a server treats its regulars: the leaderboard for them only, and them first in lists.</summary>
public sealed record MembershipSettings(ulong GuildId, bool LeaderboardRegularsOnly = false, bool RegularsFirst = false);

/// <summary>A member an administrator marked as one of the server's regulars.</summary>
public sealed record RegularMark(ulong UserId, ulong MarkedBy, DateTimeOffset MarkedAt);

/// <summary>Regulars and MembershipSettings.</summary>
public interface IMembershipStore
{
    Task<MembershipSettings> GetSettingsAsync(ulong guildId, CancellationToken cancellationToken = default);

    Task SaveSettingsAsync(MembershipSettings settings, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<RegularMark>> ListRegularsAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <summary>Marks or unmarks a regular; false when nothing changed.</summary>
    Task<bool> SetRegularAsync(ulong guildId, ulong userId, bool regular, ulong markedBy, DateTimeOffset at, CancellationToken cancellationToken = default);
}
