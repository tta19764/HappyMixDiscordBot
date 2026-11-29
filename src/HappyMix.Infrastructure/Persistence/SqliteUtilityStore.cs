using System.Globalization;
using HappyMix.Application.Abstractions.Utility;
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
        return (await db.Database.SqlQuery<PositionRow>($"SELECT Map, Name FROM UtilityPositions WHERE GuildId = {guild}").ToListAsync(cancellationToken))
            .Select(row => new UtilityPosition(row.Map, row.Name)).ToArray();
    }

    public async Task AddPositionAsync(ulong guildId, string map, string name, ulong userId, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO UtilityPositions (GuildId, Map, Name, AddedBy) VALUES ({Id(guildId)}, {map}, {name}, {Id(userId)})
            """, cancellationToken);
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
    private sealed record PositionRow(string Map, string Name);
    private sealed record ChannelRow(string ChannelId, string Map);
}
