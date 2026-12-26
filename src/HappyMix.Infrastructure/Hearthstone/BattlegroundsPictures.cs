using HappyMix.Application.Abstractions;
using HappyMix.Application.Hearthstone;
using HappyMix.Infrastructure.Persistence;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace HappyMix.Infrastructure.Hearthstone;

/// <summary>
/// Copies of the card pictures in a folder next to the database, each fetched when someone first looks at it. They can
/// all be deleted at any time. An old copy is better than none, so it stays when the source doesn't answer.
/// </summary>
internal sealed partial class BattlegroundsPictures(IBattlegroundsSource source, IClock clock, IOptions<StorageOptions> storage, ILogger<BattlegroundsPictures> logger) : IBattlegroundsPictures, IDisposable
{
    /// <summary>The folder is brought down to three quarters of this when it is exceeded.</summary>
    internal long MostBytes { get; init; } = 300L * 1024 * 1024;
    private static readonly TimeSpan Keep = TimeSpan.FromDays(30), KeepAfterPatch = TimeSpan.FromHours(12), PatchIsNew = TimeSpan.FromDays(3);
    private readonly string folder = Path.ChangeExtension(Path.GetFullPath(storage.Value.DatabasePath), null) + "-battlegrounds";
    /// <summary>A page of cards asks for dozens at once; the source gets a few at a time.</summary>
    private readonly SemaphoreSlim fetching = new(6, 6);

    public async Task<byte[]?> GetAsync(string cardId, BattlegroundsLook look, bool large, DateTimeOffset patchedAt, CancellationToken cancellationToken)
    {
        if (!cardId.All(letter => char.IsAsciiLetterOrDigit(letter) || letter == '_'))
            return null;
        var file = new FileInfo(Path.Combine(folder, $"{cardId}.{look}{(large ? ".large" : "")}"));
        if (IsFresh(file, patchedAt))
            return await File.ReadAllBytesAsync(file.FullName, cancellationToken);
        await fetching.WaitAsync(cancellationToken);
        try
        {
            file.Refresh();
            if (!IsFresh(file, patchedAt) && await source.PictureAsync(cardId, look, large, cancellationToken) is { } picture)
            {
                await SaveAsync(file, picture, cancellationToken);
                return picture;
            }
        }
        catch (Exception error) when (error is HttpRequestException or IOException || (error is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            LogFailed(logger, cardId, error.Message);
        }
        finally
        {
            fetching.Release();
        }
        return File.Exists(file.FullName) ? await File.ReadAllBytesAsync(file.FullName, cancellationToken) : null;
    }

    /// <summary>The source draws changed cards anew some time after a patch, so in its first days copies are kept shorter.</summary>
    private bool IsFresh(FileInfo file, DateTimeOffset patchedAt)
    {
        if (!file.Exists || file.LastWriteTimeUtc < patchedAt)
            return false;
        return clock.UtcNow - file.LastWriteTimeUtc < (clock.UtcNow - patchedAt < PatchIsNew ? KeepAfterPatch : Keep);
    }

    private async Task SaveAsync(FileInfo file, byte[] picture, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(folder);
        string half = $"{file.FullName}.{Guid.NewGuid():N}.tmp";
        await File.WriteAllBytesAsync(half, picture, cancellationToken);
        File.SetLastWriteTimeUtc(half, clock.UtcNow.UtcDateTime);
        File.Move(half, file.FullName, overwrite: true);
        var all = new DirectoryInfo(folder).GetFiles();
        long size = all.Sum(one => one.Length);
        if (size <= MostBytes)
            return;
        foreach (var oldest in all.OrderBy(one => one.LastWriteTimeUtc))
        {
            if (size <= MostBytes / 4 * 3)
                break;
            size -= oldest.Length;
            oldest.Delete();
        }
    }

    public void Dispose() => fetching.Dispose();

    [LoggerMessage(LogLevel.Warning, "The picture of Battlegrounds card {Card} couldn't be fetched: {Reason}")]
    private static partial void LogFailed(ILogger logger, string card, string reason);
}
