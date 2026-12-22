using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Messaging;

namespace HappyMix.Application.Inventory;

/// <summary>An item that cost <paramref name="Before"/> on <paramref name="Since"/> and costs <paramref name="Now"/> on its last check (US dollars, one piece).</summary>
public sealed record PriceMove(ValuedItem Item, decimal Before, decimal Now, DateOnly Since)
{
    public decimal Each => Now - Before;
    /// <summary>What it changed for every copy the member has.</summary>
    public decimal Total => Each * Item.Count;
    public decimal Percent => Before == 0 ? 0 : Each / Before * 100;
}

/// <param name="Moves">Every item with two prices to compare, also those that cost the same.</param>
/// <param name="Waiting">Items with only one day of prices so far.</param>
/// <param name="KeptSince">The first day with prices, when that is later than the period starts.</param>
public sealed record PriceMoves(InventoryView View, IReadOnlyList<PriceMove> Moves, int Waiting, DateOnly? KeptSince);

/// <summary>What the member's items cost now against <paramref name="Days"/> days before; who may see it is as for <see cref="GetInventoryQuery"/>.</summary>
public sealed record GetPriceMovesQuery(ulong ViewerId, ulong MemberId, int Days, string Language = "en") : IQuery<PriceMoves>;

public static class PriceHistory
{
    /// <summary>Prices are about a day apart, so a period needs some days before it to start from.</summary>
    public const int KeepDays = 100, MaxPeriod = 90;

    /// <summary>
    /// The last price against the one <paramref name="days"/> days before it, or the first known one when prices don't go back that far; null
    /// with only one day of prices.
    /// </summary>
    public static PriceMove? Move(ValuedItem item, IEnumerable<ItemPriceDay> prices, int days)
    {
        var known = prices.OrderBy(price => price.Day).ToArray();
        if (known.Length < 2)
            return null;
        var last = known[^1];
        var before = known.LastOrDefault(price => price.Day <= last.Day.AddDays(-days)) ?? known[0];
        return new PriceMove(item, before.Price, last.Price, before.Day);
    }
}
