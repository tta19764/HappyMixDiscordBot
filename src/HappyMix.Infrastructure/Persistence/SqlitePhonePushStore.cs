using System.Globalization;
using HappyMix.Application.Abstractions.Notifications;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Where phones get notifications, in the PhonePushes table.</summary>
internal sealed class SqlitePhonePushStore(IDbContextFactory<HappyMixDbContext> factory) : IPhonePushStore
{
    public async Task SetAsync(string tokenHash, string address, string language, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        // Replaces the row of this sign-in and the one of an earlier sign-in on the same phone.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO PhonePushes (TokenHash, Address, Language) VALUES ({tokenHash}, {address}, {language})
            """, cancellationToken);
    }

    public async Task<bool> HasAsync(string tokenHash, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<long>($"SELECT COUNT(*) AS Value FROM PhonePushes WHERE TokenHash = {tokenHash}").ToListAsync(cancellationToken)).First() > 0;
    }

    public async Task RemoveAsync(string tokenHash, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PhonePushes WHERE TokenHash = {tokenHash}", cancellationToken);
    }

    public async Task ForgetAsync(string address, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PhonePushes WHERE Address = {address}", cancellationToken);
    }

    public async Task<IReadOnlyList<PushPhone>> ListAsync(ulong? userId, DateTimeOffset usedSince, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string? user = userId?.ToString(CultureInfo.InvariantCulture);
        var rows = await db.Database.SqlQuery<PhoneRow>($"""
            SELECT push.Address, sign.UserId, push.Language FROM PhonePushes push JOIN PhoneSignIns sign ON sign.TokenHash = push.TokenHash
            WHERE sign.UsedUtc >= {usedSince.ToUnixTimeMilliseconds()} AND ({user} IS NULL OR sign.UserId = {user})
            """).ToListAsync(cancellationToken);
        return rows.Select(row => new PushPhone(row.Address, ulong.Parse(row.UserId, CultureInfo.InvariantCulture), row.Language)).ToArray();
    }

    private sealed record PhoneRow(string Address, string UserId, string Language);
}
