using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Clips;
using HappyMix.Application.Players;

namespace HappyMix.Application.Live;

/// <summary>
/// Small Steam pictures for games by their name, shared with the clips' game pictures (ClipGameArt, keyed
/// "play:" + the normalized name). A page looks up a few missing ones per load, in parallel and briefly; games
/// with no picture are tried again after a week; games outside Steam simply have none.
/// </summary>
public sealed class GameArtwork(IClipStore store, IGameArtLookup lookup, IClock clock)
{
    public const int LookUpPerPage = 6;
    private static readonly TimeSpan RetryMissingAfter = TimeSpan.FromDays(7), Budget = TimeSpan.FromSeconds(3);

    public static string Key(string game) => GameKeys.Normalize(game);

    /// <summary>Pictures by <see cref="Key"/>, for the games that have one.</summary>
    public async Task<IReadOnlyDictionary<string, string>> PicturesAsync(IEnumerable<string> games, CancellationToken cancellationToken)
    {
        var names = games.Where(name => !string.IsNullOrWhiteSpace(name)).DistinctBy(Key).ToDictionary(Key, name => name, StringComparer.Ordinal);
        if (names.Count == 0)
            return new Dictionary<string, string>();
        var saved = await store.GameArtAsync(names.Keys.Select(key => "play:" + key).ToArray(), cancellationToken);
        var pictures = new Dictionary<string, string>(StringComparer.Ordinal);
        var missing = new List<string>();
        foreach (var (key, _) in names)
            if (saved.TryGetValue("play:" + key, out var art) && (art.Url is not null || clock.UtcNow - art.CheckedAt < RetryMissingAfter))
            {
                if (art.Url is { } url)
                    pictures[key] = url;
            }
            else
                missing.Add(key);
        if (missing.Count == 0)
            return pictures;
        using var hurry = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        hurry.CancelAfter(Budget);
        var found = await Task.WhenAll(missing.Take(LookUpPerPage).Select(async key =>
        {
            try
            {
                return (key, Art: await lookup.FindAsync(names[key], hurry.Token));
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                return (key, Art: (Found: false, Url: (string?)null));
            }
        }));
        foreach (var (key, art) in found.Where(item => item.Art.Found))
        {
            await store.SetGameArtAsync("play:" + key, art.Url, clock.UtcNow, cancellationToken);
            if (art.Url is { } url)
                pictures[key] = url;
        }
        return pictures;
    }
}
