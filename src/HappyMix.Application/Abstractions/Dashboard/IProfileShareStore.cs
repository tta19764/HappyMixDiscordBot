namespace HappyMix.Application.Abstractions.Dashboard;

/// <summary>A link to a member's profile that opens without signing in.</summary>
/// <param name="Token">The secret part of the link.</param>
/// <param name="Parts">What the member lets the link show, from <see cref="Home.ProfileShares.Parts"/>.</param>
public sealed record ProfileShare(string Token, ulong GuildId, ulong UserId, IReadOnlyList<string> Parts);

/// <summary>Links to profiles, at most one per member and server.</summary>
public interface IProfileShareStore
{
    Task<ProfileShare?> GetAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    Task<ProfileShare?> FindAsync(string token, CancellationToken cancellationToken = default);

    /// <summary>Adds the link. A member who has one keeps its token and only changes the parts.</summary>
    Task<ProfileShare> SaveAsync(ProfileShare share, CancellationToken cancellationToken = default);

    Task RemoveAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);
}
