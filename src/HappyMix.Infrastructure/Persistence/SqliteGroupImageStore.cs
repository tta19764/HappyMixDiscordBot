using System.Globalization;
using HappyMix.Application.Abstractions.Groups;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Group pictures (GroupImages).</summary>
internal sealed class SqliteGroupImageStore(IDbContextFactory<HappyMixDbContext> factory) : IGroupImageStore
{
    public async Task<IReadOnlyDictionary<Guid, DateTimeOffset>> StampsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<Stamp>($"SELECT GroupId, UpdatedUtc FROM GroupImages WHERE GuildId = {guild}").ToListAsync(cancellationToken))
            .ToDictionary(row => Guid.Parse(row.GroupId), row => DateTimeOffset.FromUnixTimeSeconds(row.UpdatedUtc));
    }

    public async Task<GroupImage?> GetAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), group = groupId.ToString();
        var row = await db.Database.SqlQuery<Row>(
            $"SELECT ContentType, Data, UpdatedUtc FROM GroupImages WHERE GuildId = {guild} AND GroupId = {group}").FirstOrDefaultAsync(cancellationToken);
        return row is null ? null : new GroupImage(row.ContentType, row.Data, DateTimeOffset.FromUnixTimeSeconds(row.UpdatedUtc));
    }

    public async Task SetAsync(ulong guildId, Guid groupId, GroupImage? image, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), group = groupId.ToString();
        if (image is null)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM GroupImages WHERE GuildId = {guild} AND GroupId = {group}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO GroupImages (GuildId, GroupId, ContentType, Data, UpdatedUtc)
                VALUES ({guild}, {group}, {image.ContentType}, {image.Data}, {image.UpdatedAt.ToUnixTimeSeconds()})
                ON CONFLICT (GuildId, GroupId) DO UPDATE SET ContentType = excluded.ContentType, Data = excluded.Data, UpdatedUtc = excluded.UpdatedUtc
                """, cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record Stamp(string GroupId, long UpdatedUtc);
    private sealed record Row(string ContentType, byte[] Data, long UpdatedUtc);
}
