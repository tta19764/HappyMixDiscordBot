using HappyMix.Application.Stats;

namespace HappyMix.Application.Abstractions.Stats;

public enum FaceitPosted { Posted, TooSoon, Failed }

/// <param name="UserId">Who shares it.</param>
/// <param name="Maps">Best first.</param>
public sealed record FaceitMapsPost(ulong GuildId, ulong ChannelId, ulong UserId, IReadOnlyList<FaceitMember> Team, IReadOnlyList<TeamMap> Maps);

/// <summary>Posts which maps suit a team in a Discord channel. Whether the member may post there is checked before.</summary>
public interface IFaceitPublisher
{
    Task<FaceitPosted> PublishAsync(FaceitMapsPost post, CancellationToken cancellationToken);
}
