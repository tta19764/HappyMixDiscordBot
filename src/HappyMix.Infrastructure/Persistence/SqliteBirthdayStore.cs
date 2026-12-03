using System.Globalization;
using HappyMix.Application.Abstractions.Profiles;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Birthdays by Discord account (UserBirthdays).</summary>
internal sealed class SqliteBirthdayStore(IDbContextFactory<HappyMixDbContext> factory) : IBirthdayStore
{
    public async Task<Birthday?> GetAsync(ulong userId, CancellationToken cancellationToken = default) =>
        (await ListForAsync([userId], cancellationToken)) is [var first, ..] ? first : null;

    public async Task<IReadOnlyList<Birthday>> ListForAsync(IReadOnlyCollection<ulong> userIds, CancellationToken cancellationToken = default)
    {
        if (userIds.Count == 0)
            return [];
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string ids = System.Text.Json.JsonSerializer.Serialize(userIds.Select(Id).Distinct());
        var rows = await db.Database.SqlQuery<Row>(
            $"SELECT UserId, Month, Day, Year FROM UserBirthdays WHERE UserId IN (SELECT value FROM json_each({ids}))").ToListAsync(cancellationToken);
        return rows.Select(row => new Birthday(ulong.Parse(row.UserId, CultureInfo.InvariantCulture), (int)row.Month, (int)row.Day, (int?)row.Year)).ToArray();
    }

    public async Task SaveAsync(Birthday birthday, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO UserBirthdays (UserId, Month, Day, Year) VALUES ({Id(birthday.UserId)}, {birthday.Month}, {birthday.Day}, {birthday.Year})
            ON CONFLICT (UserId) DO UPDATE SET Month = excluded.Month, Day = excluded.Day, Year = excluded.Year
            """, cancellationToken);
    }

    public async Task RemoveAsync(ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM UserBirthdays WHERE UserId = {Id(userId)}", cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record Row(string UserId, long Month, long Day, long? Year);
}
