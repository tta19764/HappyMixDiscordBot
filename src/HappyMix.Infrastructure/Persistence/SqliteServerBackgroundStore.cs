using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Groups;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Backgrounds of servers (ServerBackgrounds).</summary>
internal sealed class SqliteServerBackgroundStore(IDbContextFactory<HappyMixDbContext> factory) : IServerBackgroundStore
{
    public async Task<IReadOnlyList<ServerBackground>> ListAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<NameRow>($"SELECT Id, Name FROM ServerBackgrounds WHERE GuildId = {Id(guildId)} ORDER BY UpdatedUtc, rowid").ToListAsync(cancellationToken);
        return rows.Select(row => new ServerBackground(Guid.Parse(row.Id), row.Name)).ToArray();
    }

    public async Task<GroupImage?> GetAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var row = await db.Database.SqlQuery<Row>($"SELECT ContentType, Data, UpdatedUtc FROM ServerBackgrounds WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}")
            .FirstOrDefaultAsync(cancellationToken);
        return row is null ? null : new GroupImage(row.ContentType, row.Data, DateTimeOffset.FromUnixTimeSeconds(row.UpdatedUtc));
    }

    public async Task AddAsync(ulong guildId, ServerBackground background, GroupImage picture, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ServerBackgrounds (Id, GuildId, Name, ContentType, Data, UpdatedUtc)
            VALUES ({background.Id.ToString()}, {Id(guildId)}, {background.Name}, {picture.ContentType}, {picture.Data}, {picture.UpdatedAt.ToUnixTimeSeconds()})
            """, cancellationToken);
    }

    public async Task<bool> RenameAsync(ulong guildId, Guid id, string name, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE ServerBackgrounds SET Name = {name} WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}", cancellationToken) > 0;
    }

    public async Task RemoveAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ServerBackgrounds WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}", cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record NameRow(string Id, string Name);
    private sealed record Row(string ContentType, byte[] Data, long UpdatedUtc);
}
