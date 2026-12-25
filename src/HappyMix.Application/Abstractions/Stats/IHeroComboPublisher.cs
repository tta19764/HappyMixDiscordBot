using HappyMix.Application.Stats;

namespace HappyMix.Application.Abstractions.Stats;

public enum ComboPosted { Posted, TooSoon, Failed }

/// <param name="UserId">Who shares it.</param>
/// <param name="Pairs">What the combos were found in, for the numbers of single heroes and pairs.</param>
/// <param name="Games">How many games every pair in the combos has together at least.</param>
public sealed record HeroComboPost(ulong GuildId, ulong ChannelId, ulong UserId, ComboFilter Filter, HeroPairs Pairs, IReadOnlyList<HeroCombo> Combos, int Games);

/// <summary>Posts hero combos in a Discord channel. Whether the member may post there is checked before.</summary>
public interface IHeroComboPublisher
{
    Task<ComboPosted> PublishAsync(HeroComboPost post, CancellationToken cancellationToken);
}
