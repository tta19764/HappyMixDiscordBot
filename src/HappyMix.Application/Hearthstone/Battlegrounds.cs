namespace HappyMix.Application.Hearthstone;

/// <summary>What a card of Battlegrounds is. Timewarped cards and trinkets are there only in some seasons.</summary>
public enum BattlegroundsKind { Minion, Spell, Hero, Timewarped, Trinket }

/// <param name="Text">With &lt;b&gt; and &lt;i&gt; only. For a hero, what the hero power does.</param>
/// <param name="Power">The name of the hero power.</param>
public sealed record BattlegroundsWords(string Name, string Text, string? Power = null);

/// <param name="Id">The game's own id of the card; pictures are found by it.</param>
/// <param name="Tier">Tavern tier. A Timewarped card has 3 (minor) or 5 (major).</param>
/// <param name="Attack">None for spells, heroes and trinkets.</param>
/// <param name="Cost">In gold, or Chronum for a Timewarped card; none when it isn't the card's own.</param>
/// <param name="Types">Minion types, such as "mech"; "all" is every type. For spells and trinkets, the types they are offered with.</param>
/// <param name="Keywords">What the card does itself, such as "battlecry".</param>
/// <param name="Mentions">Keywords the card gives to others or talks about.</param>
/// <param name="Duos">Only in Duos.</param>
/// <param name="Greater">A greater trinket; none for other cards.</param>
/// <param name="En">Official English words.</param>
/// <param name="Ru">Official Russian words.</param>
/// <param name="Uk">Our own Ukrainian words, as Hearthstone has none; missing until this text of the card is translated.</param>
public sealed record BattlegroundsCard(string Id, BattlegroundsKind Kind, int? Tier, int? Attack, int? Health, int? Armor, int? Cost, IReadOnlyList<string> Types,
    IReadOnlyList<string> Keywords, IReadOnlyList<string> Mentions, bool Duos, bool? Greater, BattlegroundsWords En, BattlegroundsWords Ru, BattlegroundsWords? Uk = null)
{
    /// <summary>Whether a player would see no difference. Russian words follow the English ones, so they don't count alone.</summary>
    public bool LooksLike(BattlegroundsCard other) => (Kind, Tier, Attack, Health, Armor, Cost, Duos, En) == (other.Kind, other.Tier, other.Attack, other.Health, other.Armor, other.Cost, other.Duos, other.En)
        && Types.SequenceEqual(other.Types);
}

/// <summary>The cards in the game as of one build.</summary>
public sealed record BattlegroundsPool(int Build, DateTimeOffset At, IReadOnlyList<BattlegroundsCard> Cards);

/// <summary>One card a patch added (no Before), removed (no After) or changed.</summary>
public sealed record BattlegroundsChange(BattlegroundsCard? Before, BattlegroundsCard? After);

public sealed record BattlegroundsPatch(int Build, DateTimeOffset At, IReadOnlyList<BattlegroundsChange> Changes);

/// <summary>Where the cards come from. Throws <see cref="HttpRequestException"/> or <see cref="InvalidDataException"/> when they can't be read.</summary>
public interface IBattlegroundsSource
{
    /// <summary>Every build with cards, the oldest first.</summary>
    Task<IReadOnlyList<int>> BuildsAsync(CancellationToken cancellationToken);
    Task<BattlegroundsPool> ReadAsync(int build, CancellationToken cancellationToken);
    /// <summary>A picture as PNG or WebP; none when there is no such picture.</summary>
    Task<byte[]?> PictureAsync(string cardId, BattlegroundsLook look, bool large, CancellationToken cancellationToken);
}

/// <summary>The painting of a card, or the whole card as in the game in one of its languages.</summary>
public enum BattlegroundsLook { Art, En, Ru }

/// <summary>Our own copies of the pictures: the source asks sites not to show them straight from it.</summary>
public interface IBattlegroundsPictures
{
    /// <param name="patchedAt">When the cards last changed: older copies are fetched again.</param>
    Task<byte[]?> GetAsync(string cardId, BattlegroundsLook look, bool large, DateTimeOffset patchedAt, CancellationToken cancellationToken);
}

public static class BattlegroundsPatches
{
    /// <summary>What differs between two pools: changed cards first, then added, then removed ones.</summary>
    public static IReadOnlyList<BattlegroundsChange> Compare(BattlegroundsPool before, BattlegroundsPool after)
    {
        var old = before.Cards.ToDictionary(card => card.Id, StringComparer.Ordinal);
        var now = after.Cards.ToDictionary(card => card.Id, StringComparer.Ordinal);
        return
        [
            .. after.Cards.Where(card => old.TryGetValue(card.Id, out var was) && !was.LooksLike(card)).Select(card => new BattlegroundsChange(old[card.Id], card)),
            .. after.Cards.Where(card => !old.ContainsKey(card.Id)).Select(card => new BattlegroundsChange(null, card)),
            .. before.Cards.Where(card => !now.ContainsKey(card.Id)).Select(card => new BattlegroundsChange(card, null))
        ];
    }
}
