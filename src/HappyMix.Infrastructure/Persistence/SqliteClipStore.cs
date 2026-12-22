using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Clips;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>
/// Outplayed clips posted in each server (OutplayedClips), their favourites (ClipFavorites; user "0" is the server's)
/// and each game's picture (ClipGameArt). A clip an administrator removed stays as a row with Removed = 1, so a later
/// scan doesn't bring it back. A clip Outplayed no longer has is hidden (Gone = 1) until a later check finds it again.
/// </summary>
internal sealed class SqliteClipStore(IDbContextFactory<HappyMixDbContext> factory) : IClipStore
{
    private const string Server = "0";

    public async Task<bool> AddAsync(OutplayedClip clip, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO OutplayedClips (GuildId, ClipId, Game, GameName, Url, ChannelId, ViewChannelId, MessageId, AuthorId, PostedUtc,
                VideoUrl, ImageUrl, LengthSeconds)
            VALUES ({Id(clip.GuildId)}, {clip.ClipId}, {clip.Game}, {clip.GameName}, {clip.Url}, {Id(clip.ChannelId)}, {Id(clip.ViewChannelId)},
                {Id(clip.MessageId)}, {Id(clip.AuthorId)}, {clip.PostedAt.ToUnixTimeSeconds()}, {clip.VideoUrl}, {clip.ImageUrl}, {clip.LengthSeconds})
            """, cancellationToken) > 0;
    }

    public async Task<bool> ExistsAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<long>($"SELECT COUNT(*) AS Value FROM OutplayedClips WHERE GuildId = {guild} AND ClipId = {clipId}")
            .ToListAsync(cancellationToken)).FirstOrDefault() > 0;
    }

    public async Task<OutplayedClip?> GetAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var rows = await db.Database.SqlQuery<ClipRow>($"""
            SELECT o.*, 0 AS Favorite, 0 AS MyFavorite, NULL AS GameImageUrl FROM OutplayedClips o
            WHERE o.GuildId = {guild} AND o.ClipId = {clipId} AND o.Removed = 0 AND o.Gone = 0
            """).ToListAsync(cancellationToken);
        return rows.Count == 0 ? null : Clip(rows[0]);
    }

    public async Task<IReadOnlyList<ClipGame>> GamesAsync(ulong guildId, ClipFilter filter, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var (guild, channels, author, favoriteOf, since, until) = Where(guildId, filter);
        // The newest clip's spelling of the game's name wins.
        return (await db.Database.SqlQuery<GameRow>($"""
                SELECT o.Game, (SELECT c.GameName FROM OutplayedClips c WHERE c.GuildId = o.GuildId AND c.Game = o.Game ORDER BY c.PostedUtc DESC LIMIT 1) AS Name,
                    COUNT(*) AS Count, (SELECT a.ImageUrl FROM ClipGameArt a WHERE a.Game = o.Game) AS ImageUrl
                FROM OutplayedClips o
                WHERE o.GuildId = {guild} AND o.Removed = 0 AND o.Gone = 0
                AND ({channels} IS NULL OR o.ViewChannelId IN (SELECT value FROM json_each({channels})))
                AND ({author} IS NULL OR o.AuthorId = {author})
                AND ({since} IS NULL OR o.PostedUtc >= {since}) AND ({until} IS NULL OR o.PostedUtc < {until})
                AND ({favoriteOf} IS NULL OR EXISTS (SELECT 1 FROM ClipFavorites f WHERE f.GuildId = o.GuildId AND f.ClipId = o.ClipId AND f.UserId = {favoriteOf}))
                GROUP BY o.Game
                """).ToListAsync(cancellationToken))
            .Select(row => new ClipGame(row.Game, row.Name, (int)row.Count, row.ImageUrl))
            .OrderByDescending(game => game.Count).ThenBy(game => game.Name, StringComparer.CurrentCultureIgnoreCase)
            .ToArray();
    }

    public async Task<IReadOnlyList<ClipAuthor>> AuthorsAsync(ulong guildId, ClipFilter filter, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var (guild, channels, author, favoriteOf, since, until) = Where(guildId, filter with { Author = null });
        return (await db.Database.SqlQuery<AuthorRow>($"""
                SELECT o.AuthorId, COUNT(*) AS Count FROM OutplayedClips o WHERE o.GuildId = {guild} AND o.Removed = 0 AND o.Gone = 0
                AND ({channels} IS NULL OR o.ViewChannelId IN (SELECT value FROM json_each({channels})))
                AND ({author} IS NULL OR o.AuthorId = {author})
                AND ({since} IS NULL OR o.PostedUtc >= {since}) AND ({until} IS NULL OR o.PostedUtc < {until})
                AND ({favoriteOf} IS NULL OR EXISTS (SELECT 1 FROM ClipFavorites f WHERE f.GuildId = o.GuildId AND f.ClipId = o.ClipId AND f.UserId = {favoriteOf})) GROUP BY o.AuthorId
                """).ToListAsync(cancellationToken))
            .Select(row => new ClipAuthor(Parse(row.AuthorId), (int)row.Count))
            .OrderByDescending(item => item.Count)
            .ToArray();
    }

    public async Task<ClipEntry?> FindAsync(ulong guildId, string clipId, ulong viewerId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), viewer = Id(viewerId);
        return (await db.Database.SqlQuery<ClipRow>($"""
            SELECT o.*,
                EXISTS (SELECT 1 FROM ClipFavorites f WHERE f.GuildId = o.GuildId AND f.ClipId = o.ClipId AND f.UserId = {Server}) AS Favorite,
                EXISTS (SELECT 1 FROM ClipFavorites f WHERE f.GuildId = o.GuildId AND f.ClipId = o.ClipId AND f.UserId = {viewer}) AS MyFavorite,
                (SELECT a.ImageUrl FROM ClipGameArt a WHERE a.Game = o.Game) AS GameImageUrl
            FROM OutplayedClips o WHERE o.GuildId = {guild} AND o.ClipId = {clipId} AND o.Removed = 0 AND o.Gone = 0
            """).ToListAsync(cancellationToken)).Select(Entry).FirstOrDefault();
    }

    private static ClipEntry Entry(ClipRow row) => new(Clip(row), row.Favorite == 1, row.MyFavorite == 1, row.GameImageUrl);

    public async Task<(IReadOnlyList<ClipEntry> Clips, int Total)> ListAsync(ulong guildId, ClipFilter filter, string? game, int skip, int take,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var (guild, channels, author, favoriteOf, since, until) = Where(guildId, filter);
        string viewer = Id(filter.ViewerId);
        int oldest = filter.Oldest ? 1 : 0;
        var rows = await db.Database.SqlQuery<ClipRow>($"""
            SELECT o.*,
                EXISTS (SELECT 1 FROM ClipFavorites f WHERE f.GuildId = o.GuildId AND f.ClipId = o.ClipId AND f.UserId = {Server}) AS Favorite,
                EXISTS (SELECT 1 FROM ClipFavorites f WHERE f.GuildId = o.GuildId AND f.ClipId = o.ClipId AND f.UserId = {viewer}) AS MyFavorite,
                (SELECT a.ImageUrl FROM ClipGameArt a WHERE a.Game = o.Game) AS GameImageUrl
            FROM OutplayedClips o
            WHERE o.GuildId = {guild} AND o.Removed = 0 AND o.Gone = 0
                AND ({channels} IS NULL OR o.ViewChannelId IN (SELECT value FROM json_each({channels})))
                AND ({author} IS NULL OR o.AuthorId = {author})
                AND ({since} IS NULL OR o.PostedUtc >= {since}) AND ({until} IS NULL OR o.PostedUtc < {until})
                AND ({favoriteOf} IS NULL OR EXISTS (SELECT 1 FROM ClipFavorites f WHERE f.GuildId = o.GuildId AND f.ClipId = o.ClipId AND f.UserId = {favoriteOf})) AND ({game} IS NULL OR o.Game = {game})
            ORDER BY CASE WHEN {oldest} = 1 THEN o.PostedUtc END ASC, o.PostedUtc DESC
            LIMIT {take} OFFSET {skip}
            """).ToListAsync(cancellationToken);
        var total = await db.Database.SqlQuery<long>($"""
            SELECT COUNT(*) AS Value FROM OutplayedClips o WHERE o.GuildId = {guild} AND o.Removed = 0 AND o.Gone = 0
                AND ({channels} IS NULL OR o.ViewChannelId IN (SELECT value FROM json_each({channels})))
                AND ({author} IS NULL OR o.AuthorId = {author})
                AND ({since} IS NULL OR o.PostedUtc >= {since}) AND ({until} IS NULL OR o.PostedUtc < {until})
                AND ({favoriteOf} IS NULL OR EXISTS (SELECT 1 FROM ClipFavorites f WHERE f.GuildId = o.GuildId AND f.ClipId = o.ClipId AND f.UserId = {favoriteOf})) AND ({game} IS NULL OR o.Game = {game})
            """).ToListAsync(cancellationToken);
        return (rows.Select(Entry).ToArray(), (int)total.FirstOrDefault());
    }

    public async Task SetFavoriteAsync(ulong guildId, string clipId, ulong userId, bool favorite, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = Id(userId);
        if (favorite)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"INSERT OR IGNORE INTO ClipFavorites (GuildId, ClipId, UserId) VALUES ({guild}, {clipId}, {user})", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"DELETE FROM ClipFavorites WHERE GuildId = {guild} AND ClipId = {clipId} AND UserId = {user}", cancellationToken);
    }

    public async Task<bool> RemoveAsync(ulong guildId, string clipId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ClipFavorites WHERE GuildId = {guild} AND ClipId = {clipId}", cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE OutplayedClips SET Removed = 1 WHERE GuildId = {guild} AND ClipId = {clipId} AND Removed = 0", cancellationToken) > 0;
    }

    public async Task<int> RemoveMessageAsync(ulong guildId, ulong messageId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), message = Id(messageId);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM ClipFavorites WHERE GuildId = {guild} AND ClipId IN (SELECT ClipId FROM OutplayedClips WHERE GuildId = {guild} AND MessageId = {message})
            """, cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM OutplayedClips WHERE GuildId = {guild} AND MessageId = {message} AND Removed = 0", cancellationToken);
    }

    public async Task<bool> HasGameArtAsync(string game, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<long>($"SELECT COUNT(*) AS Value FROM ClipGameArt WHERE Game = {game}").ToListAsync(cancellationToken))
            .FirstOrDefault() > 0;
    }

    public async Task<IReadOnlyDictionary<string, (string? Url, DateTimeOffset CheckedAt)>> GameArtAsync(IReadOnlyCollection<string> games,
        CancellationToken cancellationToken = default)
    {
        if (games.Count == 0)
            return new Dictionary<string, (string?, DateTimeOffset)>();
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var wanted = games.ToHashSet(StringComparer.Ordinal);
        var rows = await db.Database.SqlQuery<ArtRow>($"SELECT Game, ImageUrl, CheckedUtc FROM ClipGameArt").ToListAsync(cancellationToken);
        return rows.Where(row => wanted.Contains(row.Game))
            .ToDictionary(row => row.Game, row => (row.ImageUrl, DateTimeOffset.FromUnixTimeSeconds(row.CheckedUtc)), StringComparer.Ordinal);
    }

    private sealed record ArtRow(string Game, string? ImageUrl, long CheckedUtc);

    public async Task SetGameArtAsync(string game, string? imageUrl, DateTimeOffset checkedAt, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ClipGameArt (Game, ImageUrl, CheckedUtc) VALUES ({game}, {imageUrl}, {checkedAt.ToUnixTimeSeconds()})
            ON CONFLICT (Game) DO UPDATE SET ImageUrl = excluded.ImageUrl, CheckedUtc = excluded.CheckedUtc
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<OutplayedClip>> DueForCheckAsync(DateTimeOffset checkedBefore, int take, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        long before = checkedBefore.ToUnixTimeSeconds();
        return (await db.Database.SqlQuery<ClipRow>($"""
                SELECT o.*, 0 AS Favorite, 0 AS MyFavorite, NULL AS GameImageUrl FROM OutplayedClips o
                WHERE o.Removed = 0 AND (o.CheckedUtc IS NULL OR o.CheckedUtc < {before})
                ORDER BY o.CheckedUtc IS NOT NULL, o.CheckedUtc, o.PostedUtc DESC
                LIMIT {take}
                """).ToListAsync(cancellationToken))
            .Select(Clip).ToArray();
    }

    public async Task RecordCheckAsync(ulong guildId, string clipId, ClipCheck check, DateTimeOffset checkedAt, int hideAfter,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        long at = checkedAt.ToUnixTimeSeconds();
        if (check.Reach == ClipReach.Reachable)
        {
            string? video = check.Media?.VideoUrl, image = check.Media?.ImageUrl;
            int? length = check.Media?.LengthSeconds;
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE OutplayedClips SET CheckedUtc = {at}, Misses = 0, Gone = 0, VideoUrl = COALESCE({video}, VideoUrl),
                    ImageUrl = COALESCE({image}, ImageUrl), LengthSeconds = COALESCE(LengthSeconds, {length})
                WHERE GuildId = {guild} AND ClipId = {clipId}
                """, cancellationToken);
        }
        else if (check.Reach == ClipReach.Missing)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE OutplayedClips SET CheckedUtc = {at}, Misses = Misses + 1, Gone = CASE WHEN Misses + 1 >= {hideAfter} THEN 1 ELSE Gone END
                WHERE GuildId = {guild} AND ClipId = {clipId}
                """, cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE OutplayedClips SET CheckedUtc = {at} WHERE GuildId = {guild} AND ClipId = {clipId}", cancellationToken);
    }

    /// <summary>The filter's parameters: null ones don't narrow the list.</summary>
    private static (string Guild, string? Channels, string? Author, string? FavoriteOf, long? Since, long? Until) Where(ulong guildId, ClipFilter filter) =>
        (Id(guildId),
         filter.Channels is null ? null : JsonSerializer.Serialize(filter.Channels.Select(Id).Distinct()),
         filter.View == ClipView.Mine ? Id(filter.ViewerId) : filter.Author is { } author ? Id(author) : null,
         filter.View switch { ClipView.Favorites => Server, ClipView.MyFavorites => Id(filter.ViewerId), _ => null },
         filter.Since?.ToUnixTimeSeconds(), filter.Until?.ToUnixTimeSeconds());

    private static OutplayedClip Clip(ClipRow row) => new(Parse(row.GuildId), row.ClipId, row.Game, row.GameName, row.Url, Parse(row.ChannelId),
        Parse(row.ViewChannelId), Parse(row.MessageId), Parse(row.AuthorId), DateTimeOffset.FromUnixTimeSeconds(row.PostedUtc), row.VideoUrl, row.ImageUrl,
        row.LengthSeconds is { } length ? (int)length : null);

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record GameRow(string Game, string Name, long Count, string? ImageUrl);
    private sealed record AuthorRow(string AuthorId, long Count);
    private sealed record ClipRow(string GuildId, string ClipId, string Game, string GameName, string Url, string ChannelId, string ViewChannelId,
        string MessageId, string AuthorId, long PostedUtc, string? VideoUrl, string? ImageUrl, long? LengthSeconds, long Removed, long? CheckedUtc,
        long Misses, long Gone, long Favorite, long MyFavorite, string? GameImageUrl);
}
