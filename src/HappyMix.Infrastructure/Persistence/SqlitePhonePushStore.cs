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

    public async Task<PushChoices> GetChoicesAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var row = (await db.Database.SqlQuery<ChoiceRow>($"SELECT Kinds, Repeats FROM PushChoices WHERE UserId = {userId.ToString(CultureInfo.InvariantCulture)}")
            .ToListAsync(cancellationToken)).FirstOrDefault();
        return Choices(row?.Kinds, row?.Repeats);
    }

    public async Task SaveChoicesAsync(ulong userId, PushChoices choices, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(choices);
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO PushChoices (UserId, Kinds, Repeats)
            VALUES ({userId.ToString(CultureInfo.InvariantCulture)}, {string.Join(',', choices.Kinds.Distinct())}, {choices.Repeats})
            """, cancellationToken);
    }

    private static PushChoices Choices(string? kinds, bool? repeats) => kinds is null ? PushChoices.Default
        : new(kinds.Split(',', StringSplitOptions.RemoveEmptyEntries).Where(name => Enum.IsDefined(typeof(PushKind), name)).Select(Enum.Parse<PushKind>).ToArray(), repeats == true);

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
            SELECT push.Address, sign.UserId, push.Language, choices.Kinds, choices.Repeats FROM PhonePushes push
            JOIN PhoneSignIns sign ON sign.TokenHash = push.TokenHash LEFT JOIN PushChoices choices ON choices.UserId = sign.UserId
            WHERE sign.UsedUtc >= {usedSince.ToUnixTimeMilliseconds()} AND ({user} IS NULL OR sign.UserId = {user})
            """).ToListAsync(cancellationToken);
        return rows.Select(row => new PushPhone(row.Address, ulong.Parse(row.UserId, CultureInfo.InvariantCulture), row.Language, Choices(row.Kinds, row.Repeats))).ToArray();
    }

    private sealed record PhoneRow(string Address, string UserId, string Language, string? Kinds, bool? Repeats);

    private sealed record ChoiceRow(string Kinds, bool Repeats);
}
