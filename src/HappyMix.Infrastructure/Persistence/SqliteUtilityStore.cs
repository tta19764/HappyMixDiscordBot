using System.Globalization;
using HappyMix.Application.Abstractions.Utility;
using HappyMix.Application.Cs2;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>CS2 utility videos (UtilityClips), their lineups (UtilityLineups) and the position names servers added (UtilityPositions).</summary>
internal sealed class SqliteUtilityStore(IDbContextFactory<HappyMixDbContext> factory) : IUtilityStore
{
    public async Task<IReadOnlyList<UtilityClip>> ListAsync(ulong guildId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var rows = await db.Database.SqlQuery<ClipRow>($"""
            SELECT COALESCE(l.Id, c.Id) AS Id, c.Id AS VideoId, c.Provider, c.VideoKey, c.Url, COALESCE(l.Map, c.Map) AS Map, l.Side, l.Kind, l.Landing, l.ThrowFrom, l.StartsAt,
                c.ChannelId, c.MessageId, c.AddedBy, l.AddedBy AS SortedBy, c.AddedUtc
            FROM UtilityClips c LEFT JOIN UtilityLineups l ON l.ClipId = c.Id
            WHERE c.GuildId = {guild} ORDER BY c.AddedUtc DESC, c.rowid, l.rowid
            """).ToListAsync(cancellationToken);
        return rows.Select(row => new UtilityClip(Guid.Parse(row.Id), guildId, Enum.Parse<ClipProvider>(row.Provider), row.VideoKey, row.Url, row.Map,
            row.Side is null ? null : Enum.Parse<UtilitySide>(row.Side), row.Kind is null ? null : Enum.Parse<UtilityKind>(row.Kind), row.Landing,
            row.ThrowFrom, Parse(row.ChannelId), Parse(row.MessageId), ulong.Parse(row.AddedBy, CultureInfo.InvariantCulture),
            DateTimeOffset.FromUnixTimeSeconds(row.AddedUtc)) { VideoId = Guid.Parse(row.VideoId), SortedBy = Parse(row.SortedBy), StartsAt = row.StartsAt }).ToArray();
    }

    public async Task<bool> AddAsync(UtilityClip clip, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        string guild = Id(clip.GuildId), provider = clip.Provider.ToString();
        bool added = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO UtilityClips (Id, GuildId, Provider, VideoKey, Url, Map, ChannelId, MessageId, AddedBy, AddedUtc)
            VALUES ({clip.Id.ToString()}, {guild}, {provider}, {clip.VideoKey}, {clip.Url}, {clip.Map}, {Id(clip.ChannelId)}, {Id(clip.MessageId)},
                {Id(clip.AddedBy)}, {clip.AddedAt.ToUnixTimeSeconds()})
            """, cancellationToken) > 0;
        if (clip is { Side: { } side, Kind: { } kind, Landing: { } landing })
        {
            string video = await db.Database.SqlQuery<string>(
                $"SELECT Id AS Value FROM UtilityClips WHERE GuildId = {guild} AND Provider = {provider} AND VideoKey = {clip.VideoKey}").SingleAsync(cancellationToken);
            added = await AddLineupAsync(db, guild, video, clip.Map, side, kind, landing, clip.ThrowFrom, clip.StartsAt, clip.SortedBy ?? clip.AddedBy, cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
        return added;
    }

    /// <summary>The first lineup has the video's id, so sorting a video keeps its id. False when the video has the same lineup.</summary>
    private static async Task<bool> AddLineupAsync(HappyMixDbContext db, string guild, string video, string map, UtilitySide side, UtilityKind kind, string landing,
        string? throwFrom, int? startsAt, ulong userId, CancellationToken cancellationToken) =>
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO UtilityLineups (Id, GuildId, ClipId, Map, Side, Kind, Landing, ThrowFrom, StartsAt, AddedBy)
            SELECT CASE WHEN EXISTS (SELECT 1 FROM UtilityLineups WHERE ClipId = {video}) THEN {Guid.NewGuid().ToString()} ELSE {video} END,
                {guild}, {video}, {map}, {side.ToString()}, {kind.ToString()}, {landing}, {throwFrom}, {startsAt}, {Id(userId)}
            WHERE NOT EXISTS (SELECT 1 FROM UtilityLineups WHERE ClipId = {video} AND Map = {map} AND Side = {side.ToString()} AND Kind = {kind.ToString()}
                AND Landing = {landing} COLLATE NOCASE AND COALESCE(ThrowFrom, '') = COALESCE({throwFrom}, '') COLLATE NOCASE)
            """, cancellationToken) > 0;

    public async Task<bool> UpdateAsync(ulong guildId, Guid id, string map, UtilitySide side, UtilityKind kind, string landing, string? throwFrom, int? startsAt, ulong userId,
        CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        string guild = Id(guildId), own = id.ToString();
        bool saved = await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE UtilityLineups SET Map = {map}, Side = {side.ToString()}, Kind = {kind.ToString()}, Landing = {landing}, ThrowFrom = {throwFrom}, StartsAt = {startsAt}
            WHERE GuildId = {guild} AND Id = {own}
            """, cancellationToken) > 0;
        if (!saved && await db.Database.SqlQuery<int>($"""
                SELECT COUNT(*) AS Value FROM UtilityClips WHERE GuildId = {guild} AND Id = {own} AND NOT EXISTS (SELECT 1 FROM UtilityLineups WHERE ClipId = {own})
                """).SingleAsync(cancellationToken) > 0)
            saved = await AddLineupAsync(db, guild, own, map, side, kind, landing, throwFrom, startsAt, userId, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return saved;
    }

    public async Task<bool> RemoveAsync(ulong guildId, Guid id, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        string guild = Id(guildId), own = id.ToString();
        string video = await db.Database.SqlQuery<string>($"SELECT ClipId AS Value FROM UtilityLineups WHERE GuildId = {guild} AND Id = {own}")
            .FirstOrDefaultAsync(cancellationToken) ?? own;
        int removed = await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM UtilityLineups WHERE GuildId = {guild} AND Id = {own}", cancellationToken);
        removed += await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM UtilityClips WHERE GuildId = {guild} AND Id = {video} AND NOT EXISTS (SELECT 1 FROM UtilityLineups WHERE ClipId = {video})", cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return removed > 0;
    }

    public async Task<IReadOnlyList<UtilityPosition>> PositionsAsync(ulong guildId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<PositionRow>(
                $"SELECT Map, Name, NameUk, NameRu, X, Y, W, H, Shape, Hidden FROM UtilityPositions WHERE GuildId = {guild}").ToListAsync(cancellationToken))
            .Select(row => new UtilityPosition(row.Map, row.Name, row.NameUk, row.NameRu,
                PositionArea.Parse(row.Shape) ?? PositionArea.From(row.X, row.Y, row.W, row.H),
                Hidden: row.Hidden != 0)).ToArray();
    }

    public async Task AddPositionAsync(ulong guildId, string map, string name, ulong userId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO UtilityPositions (GuildId, Map, Name, AddedBy) VALUES ({Id(guildId)}, {map}, {name}, {Id(userId)})
            ON CONFLICT (GuildId, Map, Name) DO UPDATE SET Hidden = 0
            """, cancellationToken);
    }

    public async Task SavePositionAsync(ulong guildId, UtilityPosition position, string? renamedFrom, ulong userId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        string guild = Id(guildId), map = position.Map, user = Id(userId);
        if (renamedFrom is not null && !renamedFrom.Equals(position.Name, StringComparison.Ordinal))
        {
            bool sameName = renamedFrom.Equals(position.Name, StringComparison.OrdinalIgnoreCase);
            if (!sameName)
            {
                // The old name: a built-in callout is hidden, a server's own row goes away.
                if (UtilityMaps.IsBuiltIn(map, renamedFrom))
                    await db.Database.ExecuteSqlInterpolatedAsync($"""
                        INSERT INTO UtilityPositions (GuildId, Map, Name, AddedBy, Hidden) VALUES ({guild}, {map}, {renamedFrom}, {user}, 1)
                        ON CONFLICT (GuildId, Map, Name) DO UPDATE SET Hidden = 1, NameUk = NULL, NameRu = NULL, X = NULL, Y = NULL, W = NULL, H = NULL, Shape = NULL
                        """, cancellationToken);
                else
                    await db.Database.ExecuteSqlInterpolatedAsync(
                        $"DELETE FROM UtilityPositions WHERE GuildId = {guild} AND Map = {map} AND Name = {renamedFrom}", cancellationToken);
            }
            else
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE UtilityPositions SET Name = {position.Name} WHERE GuildId = {guild} AND Map = {map} AND Name = {renamedFrom}", cancellationToken);
            foreach (string before in UtilityMaps.OldNames(map, renamedFrom).Prepend(renamedFrom))
            {
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE UtilityLineups SET Landing = {position.Name} WHERE GuildId = {guild} AND Map = {map} AND Landing = {before} COLLATE NOCASE",
                    cancellationToken);
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE UtilityLineups SET ThrowFrom = {position.Name} WHERE GuildId = {guild} AND Map = {map} AND ThrowFrom = {before} COLLATE NOCASE",
                    cancellationToken);
            }
        }
        // The shape is the source; the box around it is kept for older readers.
        var area = position.Area;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO UtilityPositions (GuildId, Map, Name, AddedBy, NameUk, NameRu, X, Y, W, H, Shape, Hidden)
            VALUES ({guild}, {map}, {position.Name}, {user}, {position.NameUk}, {position.NameRu}, {area?.X}, {area?.Y}, {area?.W}, {area?.H}, {area?.Shape}, 0)
            ON CONFLICT (GuildId, Map, Name) DO UPDATE SET NameUk = excluded.NameUk, NameRu = excluded.NameRu,
                X = excluded.X, Y = excluded.Y, W = excluded.W, H = excluded.H, Shape = excluded.Shape, Hidden = 0
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task RemovePositionAsync(ulong guildId, string map, string name, bool builtIn, ulong userId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        if (builtIn)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO UtilityPositions (GuildId, Map, Name, AddedBy, Hidden) VALUES ({guild}, {map}, {name}, {Id(userId)}, 1)
                ON CONFLICT (GuildId, Map, Name) DO UPDATE SET Hidden = 1
                """, cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"DELETE FROM UtilityPositions WHERE GuildId = {guild} AND Map = {map} AND Name = {name}", cancellationToken);
    }

    public async Task<IReadOnlyList<UtilityChannel>> ChannelsAsync(ulong guildId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<ChannelRow>($"SELECT ChannelId, Map FROM UtilityChannels WHERE GuildId = {guild}").ToListAsync(cancellationToken))
            .Select(row => new UtilityChannel(ulong.Parse(row.ChannelId, CultureInfo.InvariantCulture), row.Map)).ToArray();
    }

    public async Task SetChannelsAsync(ulong guildId, IReadOnlyCollection<UtilityChannel> channels, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        string guild = Id(guildId);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM UtilityChannels WHERE GuildId = {guild}", cancellationToken);
        foreach (var channel in channels.DistinctBy(channel => channel.ChannelId))
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"INSERT INTO UtilityChannels (GuildId, ChannelId, Map) VALUES ({guild}, {Id(channel.ChannelId)}, {channel.Map})", cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static string? Id(ulong? value) => value?.ToString(CultureInfo.InvariantCulture);
    private static ulong? Parse(string? value) => value is null ? null : ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record ClipRow(string Id, string VideoId, string Provider, string VideoKey, string Url, string Map, string? Side, string? Kind,
        string? Landing, string? ThrowFrom, int? StartsAt, string? ChannelId, string? MessageId, string AddedBy, string? SortedBy, long AddedUtc);
    private sealed record PositionRow(string Map, string Name, string? NameUk, string? NameRu, double? X, double? Y, double? W, double? H, string? Shape,
        long Hidden);
    private sealed record ChannelRow(string ChannelId, string Map);
}
