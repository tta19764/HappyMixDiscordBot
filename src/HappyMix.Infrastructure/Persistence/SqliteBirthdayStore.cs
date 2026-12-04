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

    public async Task<int?> GetAlertAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = Id(userId);
        var rows = await db.Database.SqlQuery<long>($"SELECT DaysBefore AS Value FROM BirthdayAlerts WHERE GuildId = {guild} AND UserId = {user}")
            .ToListAsync(cancellationToken);
        return rows is [var days, ..] ? (int)days : null;
    }

    public async Task SetAlertAsync(ulong guildId, ulong userId, int? daysBefore, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = Id(userId);
        if (daysBefore is not { } days)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM BirthdayAlerts WHERE GuildId = {guild} AND UserId = {user}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO BirthdayAlerts (GuildId, UserId, DaysBefore) VALUES ({guild}, {user}, {days})
                ON CONFLICT (GuildId, UserId) DO UPDATE SET DaysBefore = excluded.DaysBefore
                """, cancellationToken);
    }

    public async Task<IReadOnlyList<BirthdayAlert>> AlertsAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<AlertRow>($"SELECT GuildId, UserId, DaysBefore FROM BirthdayAlerts").ToListAsync(cancellationToken);
        return rows.Select(row => new BirthdayAlert(ulong.Parse(row.GuildId, CultureInfo.InvariantCulture), ulong.Parse(row.UserId, CultureInfo.InvariantCulture),
            (int)row.DaysBefore)).ToArray();
    }

    public async Task<bool> MarkSentAsync(ulong guildId, ulong userId, ulong birthdayUserId, int year, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = Id(userId), birthday = Id(birthdayUserId);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO BirthdayAlertsSent (GuildId, UserId, BirthdayUserId, Year) VALUES ({guild}, {user}, {birthday}, {year})
            """, cancellationToken) > 0;
    }

    private sealed record AlertRow(string GuildId, string UserId, long DaysBefore);

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record Row(string UserId, long Month, long Day, long? Year);
}
