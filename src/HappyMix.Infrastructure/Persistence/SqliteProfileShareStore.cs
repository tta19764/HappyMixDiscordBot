using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Links to members' profiles (ProfileShares).</summary>
internal sealed class SqliteProfileShareStore(IDbContextFactory<HappyMixDbContext> factory) : IProfileShareStore
{
    public async Task<ProfileShare?> GetAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return Read(await db.Database.SqlQuery<Row>($"SELECT Token, GuildId, UserId, Parts FROM ProfileShares WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}")
            .FirstOrDefaultAsync(cancellationToken));
    }

    public async Task<ProfileShare?> FindAsync(string token, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return Read(await db.Database.SqlQuery<Row>($"SELECT Token, GuildId, UserId, Parts FROM ProfileShares WHERE Token = {token}").FirstOrDefaultAsync(cancellationToken));
    }

    public async Task<ProfileShare> SaveAsync(ProfileShare share, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ProfileShares (Token, GuildId, UserId, Parts) VALUES ({share.Token}, {Id(share.GuildId)}, {Id(share.UserId)}, {string.Join(',', share.Parts)})
            ON CONFLICT (GuildId, UserId) DO UPDATE SET Parts = excluded.Parts
            """, cancellationToken);
        return await GetAsync(share.GuildId, share.UserId, cancellationToken) ?? share;
    }

    public async Task RemoveAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ProfileShares WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}", cancellationToken);
    }

    private static ProfileShare? Read(Row? row) => row is null ? null : new ProfileShare(row.Token, ulong.Parse(row.GuildId, CultureInfo.InvariantCulture),
        ulong.Parse(row.UserId, CultureInfo.InvariantCulture), row.Parts.Split(',', StringSplitOptions.RemoveEmptyEntries));

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record Row(string Token, string GuildId, string UserId, string Parts);
}
