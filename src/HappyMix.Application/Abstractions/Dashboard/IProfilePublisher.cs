using HappyMix.Application.Abstractions.Groups;
using HappyMix.Application.Home;

namespace HappyMix.Application.Abstractions.Dashboard;

public enum ProfilePosted { Posted, TooSoon, Failed }

/// <param name="Picture">Their own background, when it isn't at a public address.</param>
public sealed record ProfilePost(ulong ChannelId, SharedProfile Profile, GroupImage? Picture);

/// <summary>Posts a member's profile in a Discord channel. Whether the member may post there is checked before.</summary>
public interface IProfilePublisher
{
    Task<ProfilePosted> PublishAsync(ProfilePost post, CancellationToken cancellationToken);
}
