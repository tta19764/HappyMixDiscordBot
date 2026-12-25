using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Stats;

/// <param name="Pairs">What the combos were found in; null when STRATZ isn't set up or never answered.</param>
/// <param name="Games">How many games every pair in the combos has together at least.</param>
/// <param name="Error">Why the newest numbers couldn't be read; older ones are used when there are any.</param>
public sealed record FoundCombos(bool Enabled, HeroPairs? Pairs, IReadOnlyList<HeroCombo> Combos, int Games, string? Error);

/// <summary>Dota 2 heroes that win together, found in STRATZ's games of every pair.</summary>
public sealed record FindHeroCombosQuery(ComboFilter Filter) : IQuery<FoundCombos>;

internal sealed class HeroComboHandler(IGameFeatureStore store, IEnumerable<IHeroMetaSource> sources, IClock clock) : IQueryHandler<FindHeroCombosQuery, FoundCombos>
{
    /// <summary>The numbers are of whole weeks, so asking once a day is enough.</summary>
    private static readonly TimeSpan KeptFor = TimeSpan.FromDays(1);
    /// <summary>After a failure the older numbers are shown for this long before STRATZ is asked again.</summary>
    private static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(15);

    public async Task<Result<FoundCombos>> Handle(FindHeroCombosQuery query, CancellationToken cancellationToken)
    {
        if (sources.FirstOrDefault(source => source.Enabled) is not { } stratz)
            return new FoundCombos(false, null, [], HeroCombos.LeastGames, null);
        var (pairs, error) = await PairsAsync(stratz, query.Filter.Rank);
        var (combos, games) = pairs is null ? ([], HeroCombos.LeastGames) : HeroCombos.Find(pairs, query.Filter);
        return new FoundCombos(true, pairs, combos, games, error);
    }

    private async Task<(HeroPairs? Pairs, string? Error)> PairsAsync(IHeroMetaSource stratz, MetaRank rank)
    {
        string key = $"stratz-pairs:{rank}";
        HeroPairs? old = null;
        if (await store.GetCachedAsync(key) is { } hit)
        {
            try
            {
                old = JsonSerializer.Deserialize<HeroPairs>(hit.Payload, GameStats.Json);
            }
            catch (JsonException)
            {
                old = null;
            }
            if (old is not null && clock.UtcNow - hit.FetchedAt < KeptFor)
                return (old, clock.UtcNow - old.FetchedAt < KeptFor + RetryAfter ? null : "STRATZ didn't answer.");
        }
        // Not stopped when the reader leaves: the answer takes many requests and is kept for everyone.
        var fetched = await stratz.GetHeroPairsAsync(rank, CancellationToken.None);
        if (fetched is { Status: StatsStatus.Ok, Profile: { } pairs })
        {
            await store.SaveCachedAsync(key, JsonSerializer.Serialize(pairs, GameStats.Json), clock.UtcNow);
            return (pairs, null);
        }
        if (old is not null)
            await store.SaveCachedAsync(key, JsonSerializer.Serialize(old, GameStats.Json), clock.UtcNow - KeptFor + RetryAfter);
        return (old, fetched.Reason ?? "STRATZ didn't answer.");
    }
}
