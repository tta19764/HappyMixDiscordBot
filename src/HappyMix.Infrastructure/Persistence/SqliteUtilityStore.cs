using System.Globalization;
using HappyMix.Application.Abstractions.Utility;
using HappyMix.Application.Cs2;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>CS2 utility videos (UtilityClips) and the position names servers added (UtilityPositions).</summary>
internal sealed class SqliteUtilityStore(IDbContextFactory<HappyMixDbContext> factory) : IUtilityStore
{
    public async Task<IReadOnlyList<UtilityClip>> ListAsync(ulong guildId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var rows = await db.Database.SqlQuery<ClipRow>($"SELECT * FROM UtilityClips WHERE GuildId = {guild} ORDER BY AddedUtc DESC")
            .ToListAsync(cancellationToken);
        return rows.Select(row => new UtilityClip(Guid.Parse(row.Id), guildId, Enum.Parse<ClipProvider>(row.Provider), row.VideoKey, row.Url, row.Map,
            row.Side is null ? null : Enum.Parse<UtilitySide>(row.Side), row.Kind is null ? null : Enum.Parse<UtilityKind>(row.Kind), row.Landing,
            row.ThrowFrom, Parse(row.ChannelId), Parse(row.MessageId), ulong.Parse(row.AddedBy, CultureInfo.InvariantCulture),
            DateTimeOffset.FromUnixTimeSeconds(row.AddedUtc))).ToArray();
    }

    public async Task<bool> AddAsync(UtilityClip clip, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        int added = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO UtilityClips (Id, GuildId, Provider, VideoKey, Url, Map, Side, Kind, Landing, ThrowFrom, ChannelId, MessageId, AddedBy, AddedUtc)
            VALUES ({clip.Id.ToString()}, {Id(clip.GuildId)}, {clip.Provider.ToString()}, {clip.VideoKey}, {clip.Url}, {clip.Map},
                {clip.Side?.ToString()}, {clip.Kind?.ToString()}, {clip.Landing}, {clip.ThrowFrom}, {Id(clip.ChannelId)}, {Id(clip.MessageId)},
                {Id(clip.AddedBy)}, {clip.AddedAt.ToUnixTimeSeconds()})
            """, cancellationToken);
        return added > 0;
    }

    public async Task<bool> UpdateAsync(ulong guildId, Guid id, string map, UtilitySide? side, UtilityKind? kind, string? landing, string? throwFrom,
        CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE UtilityClips SET Map = {map}, Side = {side?.ToString()}, Kind = {kind?.ToString()}, Landing = {landing}, ThrowFrom = {throwFrom}
            WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}
            """, cancellationToken) > 0;
    }

    public async Task<bool> RemoveAsync(ulong guildId, Guid id, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM UtilityClips WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}", cancellationToken) > 0;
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
                    $"UPDATE UtilityClips SET Landing = {position.Name} WHERE GuildId = {guild} AND Map = {map} AND Landing = {before} COLLATE NOCASE",
                    cancellationToken);
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE UtilityClips SET ThrowFrom = {position.Name} WHERE GuildId = {guild} AND Map = {map} AND ThrowFrom = {before} COLLATE NOCASE",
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

    public async Task<IReadOnlyDictionary<string, DateTimeOffset>> MapImagesAsync(ulong guildId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<ImageStamp>($"SELECT Map, UpdatedUtc FROM UtilityMapImages WHERE GuildId = {guild}")
                .ToListAsync(cancellationToken))
            .ToDictionary(row => row.Map, row => DateTimeOffset.FromUnixTimeSeconds(row.UpdatedUtc));
    }

    public async Task<UtilityMapImage?> MapImageAsync(ulong guildId, string map, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var row = await db.Database.SqlQuery<ImageRow>(
            $"SELECT Map, ContentType, Data, UpdatedUtc FROM UtilityMapImages WHERE GuildId = {guild} AND Map = {map}").FirstOrDefaultAsync(cancellationToken);
        return row is null ? null : new UtilityMapImage(row.Map, row.ContentType, row.Data, DateTimeOffset.FromUnixTimeSeconds(row.UpdatedUtc));
    }

    public async Task SetMapImageAsync(ulong guildId, string map, string? contentType, byte[]? data, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        string guild = Id(guildId);
        bool remove = data is null || contentType is null;
        bool had = await db.Database.SqlQuery<int>($"SELECT COUNT(*) AS Value FROM UtilityMapImages WHERE GuildId = {guild} AND Map = {map}")
            .SingleAsync(cancellationToken) > 0;
        if (had == remove && MapGuides.Find(map) is not null)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE UtilityPositions SET X = NULL, Y = NULL, W = NULL, H = NULL, Shape = NULL WHERE GuildId = {guild} AND Map = {map}", cancellationToken);
        if (remove)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM UtilityMapImages WHERE GuildId = {guild} AND Map = {map}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO UtilityMapImages (GuildId, Map, ContentType, Data, UpdatedUtc) VALUES ({guild}, {map}, {contentType}, {data}, {DateTimeOffset.UtcNow.ToUnixTimeSeconds()})
                ON CONFLICT (GuildId, Map) DO UPDATE SET ContentType = excluded.ContentType, Data = excluded.Data, UpdatedUtc = excluded.UpdatedUtc
                """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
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

    private sealed record ClipRow(string Id, string GuildId, string Provider, string VideoKey, string Url, string Map, string? Side, string? Kind,
        string? Landing, string? ThrowFrom, string? ChannelId, string? MessageId, string AddedBy, long AddedUtc);
    private sealed record PositionRow(string Map, string Name, string? NameUk, string? NameRu, double? X, double? Y, double? W, double? H, string? Shape,
        long Hidden);
    private sealed record ImageStamp(string Map, long UpdatedUtc);
    private sealed record ImageRow(string Map, string ContentType, byte[] Data, long UpdatedUtc);
    private sealed record ChannelRow(string ChannelId, string Map);
}
