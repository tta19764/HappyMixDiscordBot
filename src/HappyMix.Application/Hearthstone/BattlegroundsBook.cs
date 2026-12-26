using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Stats;
using Microsoft.Extensions.Logging;

namespace HappyMix.Application.Hearthstone;

/// <param name="Pool">None until the cards were read for the first time.</param>
/// <param name="CheckedAt">When the source last answered; none after a restart, until the next check.</param>
/// <param name="Failed">The source didn't answer the last time; the cards are from before.</param>
public sealed record BattlegroundsState(BattlegroundsPool? Pool, IReadOnlyList<BattlegroundsPatch> Patches, DateTimeOffset? CheckedAt, bool Failed);

/// <summary>
/// The cards of Battlegrounds and what the last patches changed. Kept in the shared cache, so pages never wait for the
/// source and still have cards when it is down. <see cref="RefreshAsync"/> runs as a job: it reads new builds one after
/// another, and the first time also goes back through older ones to have patches to show.
/// </summary>
public sealed partial class BattlegroundsBook(IGameFeatureStore store, IBattlegroundsSource source, IClock clock, ILogger<BattlegroundsBook> logger) : IDisposable
{
    public const string CacheKey = "battlegrounds-v1";
    /// <summary>Patches kept, and how many builds are looked through for them at first; most builds change no card.</summary>
    public const int Patches = 10, LookBack = 14;
    private readonly SemaphoreSlim reading = new(1, 1), refreshing = new(1, 1);
    private Saved? saved;
    private Shown? shown;
    private DateTimeOffset? checkedAt;
    private bool failed;

    /// <param name="Oldest">The oldest pool read so far; none when looking back is finished.</param>
    private sealed record Saved(BattlegroundsPool Newest, BattlegroundsPool? Oldest, int Back, BattlegroundsPatch[] Patches);

    /// <summary>What is kept with Ukrainian words added.</summary>
    private sealed record Shown(Saved From, BattlegroundsPool Pool, BattlegroundsPatch[] Patches);

    public async Task<BattlegroundsState> GetAsync(CancellationToken cancellationToken)
    {
        if (await LoadAsync(cancellationToken) is not { } now)
            return new BattlegroundsState(null, [], checkedAt, failed);
        // Ukrainian is ours and may be better in the next release, so it isn't kept with the cards.
        if (shown is not { } known || !ReferenceEquals(known.From, now))
            shown = known = new Shown(now, now.Newest with { Cards = now.Newest.Cards.Select(BattlegroundsUkrainian.Translate).ToArray() }, now.Patches.Select(patch => patch with
            {
                Changes = patch.Changes.Select(change => new BattlegroundsChange(change.Before is { } before ? BattlegroundsUkrainian.Translate(before) : null,
                    change.After is { } after ? BattlegroundsUkrainian.Translate(after) : null)).ToArray()
            }).ToArray());
        return new BattlegroundsState(known.Pool, known.Patches, checkedAt, failed);
    }

    /// <summary>Reads what is new. Whatever was read before a failure is kept, and the next run goes on from there.</summary>
    public async Task RefreshAsync(CancellationToken cancellationToken)
    {
        await refreshing.WaitAsync(cancellationToken);
        try
        {
            var now = await LoadAsync(cancellationToken);
            var builds = await source.BuildsAsync(cancellationToken);
            if (builds.Count == 0)
                throw new InvalidDataException("There are no builds.");
            if (now is null)
            {
                var newest = await ReadAsync(builds[^1], null, cancellationToken);
                now = await SaveAsync(new Saved(newest, newest, 0, []), cancellationToken);
            }
            foreach (int build in builds.Where(build => build > now.Newest.Build).ToArray())
            {
                var pool = await ReadAsync(build, now.Newest, cancellationToken);
                now = await SaveAsync(now with { Newest = pool, Patches = Kept(now.Patches.Concat(Patch(now.Newest, pool))) }, cancellationToken);
            }
            checkedAt = clock.UtcNow;
            failed = false;
            while (now.Oldest is { } oldest)
            {
                int? build = now.Back < LookBack && now.Patches.Length < Patches ? builds.Where(item => item < oldest.Build).Select(item => (int?)item).LastOrDefault() : null;
                var pool = build is { } older ? await source.ReadAsync(older, cancellationToken) : null;
                // Builds from before the pool was marked have no cards: there is nothing to compare with.
                now = await SaveAsync(pool is null || pool.Cards.Count == 0 ? now with { Oldest = null }
                    : now with { Oldest = pool, Back = now.Back + 1, Patches = Kept(now.Patches.Concat(Patch(pool, oldest))) }, cancellationToken);
            }
        }
        catch (Exception error) when (error is HttpRequestException or InvalidDataException or JsonException or System.Xml.XmlException or IOException
            || error is OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            // While looking back the newest cards are known already.
            failed = checkedAt is not { } at || clock.UtcNow - at > TimeSpan.FromMinutes(10);
            LogFailed(logger, error.Message);
        }
        finally
        {
            refreshing.Release();
        }
    }

    public void Dispose()
    {
        reading.Dispose();
        refreshing.Dispose();
    }

    /// <summary>A build with next to no cards is a mistake of the source, not a patch.</summary>
    private async Task<BattlegroundsPool> ReadAsync(int build, BattlegroundsPool? before, CancellationToken cancellationToken)
    {
        var pool = await source.ReadAsync(build, cancellationToken);
        return pool.Cards.Count > (before?.Cards.Count ?? 0) / 3 ? pool : throw new InvalidDataException($"Build {build} has only {pool.Cards.Count} cards.");
    }

    private static IEnumerable<BattlegroundsPatch> Patch(BattlegroundsPool before, BattlegroundsPool after) =>
        BattlegroundsPatches.Compare(before, after) is { Count: > 0 } changes ? [new BattlegroundsPatch(after.Build, after.At, changes)] : [];

    private static BattlegroundsPatch[] Kept(IEnumerable<BattlegroundsPatch> patches) => patches.OrderByDescending(patch => patch.Build).Take(Patches).ToArray();

    private async Task<Saved> SaveAsync(Saved next, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        await store.SaveCachedAsync(CacheKey, JsonSerializer.Serialize(next, GameStats.Json), clock.UtcNow);
        return saved = next;
    }

    private async Task<Saved?> LoadAsync(CancellationToken cancellationToken)
    {
        if (saved is { } known)
            return known;
        await reading.WaitAsync(cancellationToken);
        try
        {
            if (saved is null && await store.GetCachedAsync(CacheKey) is { } hit)
                saved = JsonSerializer.Deserialize<Saved>(hit.Payload, GameStats.Json);
        }
        catch (JsonException)
        {
            // Written by another version: read again.
        }
        finally
        {
            reading.Release();
        }
        return saved;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not read the cards of Hearthstone Battlegrounds: {Reason}")]
    private static partial void LogFailed(ILogger logger, string reason);
}
