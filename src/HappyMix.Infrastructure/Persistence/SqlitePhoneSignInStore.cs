using System.Globalization;
using HappyMix.Application.Abstractions.Profiles;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Sign-ins of the phone app, in the PhoneSignIns table.</summary>
internal sealed class SqlitePhoneSignInStore(IDbContextFactory<HappyMixDbContext> factory) : IPhoneSignInStore
{
    public async Task<PhoneSignIn?> GetAsync(string tokenHash, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var row = await db.Database.SqlQuery<SignInRow>($"SELECT TokenHash, UserId, CreatedUtc, UsedUtc FROM PhoneSignIns WHERE TokenHash = {tokenHash}")
            .SingleOrDefaultAsync(cancellationToken);
        return row is null ? null : new PhoneSignIn(row.TokenHash, ulong.Parse(row.UserId, CultureInfo.InvariantCulture),
            DateTimeOffset.FromUnixTimeMilliseconds(row.CreatedUtc), DateTimeOffset.FromUnixTimeMilliseconds(row.UsedUtc));
    }

    public async Task AddAsync(PhoneSignIn signIn, DateTimeOffset forgetBefore, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PhoneSignIns WHERE UsedUtc < {forgetBefore.ToUnixTimeMilliseconds()}", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO PhoneSignIns (TokenHash, UserId, CreatedUtc, UsedUtc)
            VALUES ({signIn.TokenHash}, {signIn.UserId.ToString(CultureInfo.InvariantCulture)}, {signIn.CreatedAt.ToUnixTimeMilliseconds()}, {signIn.UsedAt.ToUnixTimeMilliseconds()})
            """, cancellationToken);
    }

    public async Task SetUsedAsync(string tokenHash, DateTimeOffset usedAt, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE PhoneSignIns SET UsedUtc = {usedAt.ToUnixTimeMilliseconds()} WHERE TokenHash = {tokenHash}", cancellationToken);
    }

    public async Task RemoveAsync(string tokenHash, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PhoneSignIns WHERE TokenHash = {tokenHash}", cancellationToken);
    }

    private sealed record SignInRow(string TokenHash, string UserId, long CreatedUtc, long UsedUtc);
}
