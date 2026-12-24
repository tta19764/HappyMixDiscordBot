using System.Globalization;
using HappyMix.Application.Abstractions.Streaks;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Streaks (Streaks, RemindedAt in Unix seconds) and the days that were done (StreakDays, as 2026-12-24).</summary>
internal sealed class SqliteStreakStore(IDbContextFactory<HappyMixDbContext> factory) : IStreakStore
{
    public Task<IReadOnlyList<Streak>> ListAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default) =>
        ReadAsync($"SELECT * FROM Streaks WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} ORDER BY rowid", cancellationToken);

    public Task<IReadOnlyList<Streak>> EnabledAsync(CancellationToken cancellationToken = default) =>
        ReadAsync($"SELECT * FROM Streaks WHERE Enabled = 1 ORDER BY rowid", cancellationToken);

    public async Task<Streak?> FindAsync(Guid id, CancellationToken cancellationToken = default) =>
        (await ReadAsync($"SELECT * FROM Streaks WHERE Id = {id.ToString()}", cancellationToken)) is [var streak, ..] ? streak : null;

    public async Task SaveAsync(Streak streak, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO Streaks (Id, GuildId, UserId, Name, FirstAt, Every, Target, ChannelId, Enabled, StartDays, StartDay)
            VALUES ({streak.Id.ToString()}, {Id(streak.GuildId)}, {Id(streak.UserId)}, {streak.Name}, {streak.FirstAt}, {streak.Every}, {streak.Target.ToString()},
                {(streak.ChannelId is { } channel ? Id(channel) : null)}, {streak.Enabled}, {streak.StartDays}, {Day(streak.StartDay)})
            ON CONFLICT (Id) DO UPDATE SET Name = excluded.Name, FirstAt = excluded.FirstAt, Every = excluded.Every, Target = excluded.Target, ChannelId = excluded.ChannelId,
                Enabled = excluded.Enabled, StartDays = excluded.StartDays, StartDay = excluded.StartDay
            """, cancellationToken);
    }

    public async Task RemoveAsync(Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var change = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM StreakDays WHERE StreakId = {id.ToString()}", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM Streaks WHERE Id = {id.ToString()}", cancellationToken);
        await change.CommitAsync(cancellationToken);
    }

    public async Task SetRemindedAsync(Guid id, DateTimeOffset? at, StreakMessage? message, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE Streaks SET RemindedAt = {at?.ToUnixTimeSeconds()}, MessageChannelId = {(message is null ? null : Id(message.ChannelId))},
                MessageId = {(message is null ? null : Id(message.MessageId))} WHERE Id = {id.ToString()}
            """, cancellationToken);
    }

    public async Task<ILookup<Guid, DateOnly>> DaysAsync(IReadOnlyCollection<Guid> streaks, CancellationToken cancellationToken = default)
    {
        var wanted = streaks.Select(id => id.ToString()).ToArray();
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (wanted.Length == 0 ? [] : await db.Database.SqlQuery<DayRow>($"SELECT StreakId, Day FROM StreakDays").Where(row => wanted.Contains(row.StreakId)).ToListAsync(cancellationToken))
            .ToLookup(row => Guid.Parse(row.StreakId), row => DateOnly.ParseExact(row.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture));
    }

    public async Task SetDayAsync(Guid id, DateOnly day, bool done, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        if (done)
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT OR IGNORE INTO StreakDays (StreakId, Day) VALUES ({id.ToString()}, {Day(day)})", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM StreakDays WHERE StreakId = {id.ToString()} AND Day = {Day(day)}", cancellationToken);
    }

    private async Task<IReadOnlyList<Streak>> ReadAsync(FormattableString query, CancellationToken cancellationToken)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<StreakRow>(query).ToListAsync(cancellationToken)).Select(row => new Streak(Guid.Parse(row.Id), Number(row.GuildId), Number(row.UserId),
            row.Name, row.FirstAt, row.Every, Enum.Parse<StreakTarget>(row.Target), row.ChannelId is null ? null : Number(row.ChannelId), row.Enabled, row.StartDays,
            DateOnly.ParseExact(row.StartDay, "yyyy-MM-dd", CultureInfo.InvariantCulture), row.RemindedAt is { } at ? DateTimeOffset.FromUnixTimeSeconds(at) : null,
            row is { MessageChannelId: { } channel, MessageId: { } message } ? new StreakMessage(Number(channel), Number(message)) : null)).ToArray();
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Number(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);
    private static string Day(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private sealed record StreakRow(string Id, string GuildId, string UserId, string Name, int FirstAt, int Every, string Target, string? ChannelId, bool Enabled, int StartDays,
        string StartDay, long? RemindedAt, string? MessageChannelId, string? MessageId);
    private sealed record DayRow(string StreakId, string Day);
}
