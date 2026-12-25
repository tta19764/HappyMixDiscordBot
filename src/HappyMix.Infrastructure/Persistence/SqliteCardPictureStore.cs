using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Pictures of mini profiles (CardPictures).</summary>
internal sealed class SqliteCardPictureStore(IDbContextFactory<HappyMixDbContext> factory) : ICardPictureStore
{
    public async Task<DateTimeOffset?> StampAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var found = await db.Database.SqlQuery<long>($"SELECT UpdatedUtc AS Value FROM CardPictures WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}")
            .ToListAsync(cancellationToken);
        return found.Count == 0 ? null : DateTimeOffset.FromUnixTimeSeconds(found[0]);
    }

    public async Task<IReadOnlyDictionary<ulong, DateTimeOffset>> StampsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<Stamp>($"SELECT UserId, UpdatedUtc FROM CardPictures WHERE GuildId = {Id(guildId)}").ToListAsync(cancellationToken))
            .ToDictionary(row => ulong.Parse(row.UserId, CultureInfo.InvariantCulture), row => DateTimeOffset.FromUnixTimeSeconds(row.UpdatedUtc));
    }

    public async Task<GroupImage?> GetAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var row = await db.Database.SqlQuery<Row>(
            $"SELECT ContentType, Data, UpdatedUtc FROM CardPictures WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}").FirstOrDefaultAsync(cancellationToken);
        return row is null ? null : new GroupImage(row.ContentType, row.Data, DateTimeOffset.FromUnixTimeSeconds(row.UpdatedUtc));
    }

    public async Task SetAsync(ulong guildId, ulong userId, GroupImage? picture, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        if (picture is null)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM CardPictures WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO CardPictures (GuildId, UserId, ContentType, Data, UpdatedUtc)
                VALUES ({Id(guildId)}, {Id(userId)}, {picture.ContentType}, {picture.Data}, {picture.UpdatedAt.ToUnixTimeSeconds()})
                ON CONFLICT (GuildId, UserId) DO UPDATE SET ContentType = excluded.ContentType, Data = excluded.Data, UpdatedUtc = excluded.UpdatedUtc
                """, cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record Stamp(string UserId, long UpdatedUtc);
    private sealed record Row(string ContentType, byte[] Data, long UpdatedUtc);
}
