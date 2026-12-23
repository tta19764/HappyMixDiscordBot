using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Inventory;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Inventory;

/// <summary>Asks CSFloat for a few due prices by float; run by the inventory job. Does nothing without a CSFloat key.</summary>
public sealed record RefreshFloatPricesCommand : ICommand;

internal sealed class FloatPriceHandlers(IInventoryStore store, ICsFloatListings listings, IClock clock) : ICommandHandler<RefreshFloatPricesCommand>
{
    /// <summary>With the job every 10 minutes, about 2,900 items a day.</summary>
    internal const int PerRun = 20;
    internal static readonly TimeSpan MaxAge = TimeSpan.FromHours(24);

    public async Task<Result> Handle(RefreshFloatPricesCommand command, CancellationToken cancellationToken)
    {
        if (!listings.Enabled)
            return Result.Success();
        foreach (var due in await store.DueFloatPricesAsync(clock.UtcNow - MaxAge, PerRun, cancellationToken))
        {
            var found = await listings.CheapestAsync(due.MarketHashName, due.Wear, cancellationToken);
            if (found.Status == PriceLookupStatus.RateLimited)
                break;
            // A failed search keeps the old price but moves the item to the back of the queue.
            await store.SaveFloatPriceAsync(found.Status == PriceLookupStatus.Failed ? due with { CheckedAt = clock.UtcNow }
                : due with { Price = found.Price, ListingId = found.ListingId, CheckedAt = clock.UtcNow }, cancellationToken);
        }
        return Result.Success();
    }
}
