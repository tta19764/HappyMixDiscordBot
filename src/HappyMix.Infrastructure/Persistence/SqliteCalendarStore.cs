using System.Globalization;
using HappyMix.Application.Abstractions.Calendar;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Added celebrations (Celebrations), the ones turned off (HiddenCelebrations) and vacations (Vacations, days as 2026-12-24).</summary>
internal sealed class SqliteCalendarStore(IDbContextFactory<HappyMixDbContext> factory) : ICalendarStore
{
    public async Task<IReadOnlyList<OwnCelebration>> CelebrationsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<CelebrationRow>($"SELECT Id, AddedBy, Name, About, Month, Day, Year FROM Celebrations WHERE GuildId = {Id(guildId)}")
            .ToListAsync(cancellationToken);
        return rows.Select(row => new OwnCelebration(Guid.Parse(row.Id), guildId, Number(row.AddedBy), row.Name, row.About, (int)row.Month, (int)row.Day, (int?)row.Year)).ToArray();
    }

    public async Task SaveCelebrationAsync(OwnCelebration celebration, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO Celebrations (Id, GuildId, AddedBy, Name, About, Month, Day, Year)
            VALUES ({celebration.Id.ToString()}, {Id(celebration.GuildId)}, {Id(celebration.AddedBy)}, {celebration.Name}, {celebration.About}, {celebration.Month}, {celebration.Day}, {celebration.Year})
            ON CONFLICT (Id) DO UPDATE SET Name = excluded.Name, About = excluded.About, Month = excluded.Month, Day = excluded.Day, Year = excluded.Year
            """, cancellationToken);
    }

    public async Task RemoveCelebrationAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), key = id.ToString();
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM Celebrations WHERE GuildId = {guild} AND Id = {key}", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM HiddenCelebrations WHERE GuildId = {guild} AND CelebrationId = {key}", cancellationToken);
    }

    public async Task<IReadOnlySet<string>> HiddenAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<string>($"SELECT CelebrationId AS Value FROM HiddenCelebrations WHERE GuildId = {Id(guildId)}").ToListAsync(cancellationToken))
            .ToHashSet(StringComparer.Ordinal);
    }

    public async Task SetHiddenAsync(ulong guildId, string id, bool hidden, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        if (hidden)
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT OR IGNORE INTO HiddenCelebrations (GuildId, CelebrationId) VALUES ({guild}, {id})", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM HiddenCelebrations WHERE GuildId = {guild} AND CelebrationId = {id}", cancellationToken);
    }

    public async Task<IReadOnlyList<Vacation>> VacationsAsync(ulong guildId, DateOnly from, DateOnly until, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<VacationRow>(
            $"SELECT Id, UserId, FirstDay, LastDay, Note FROM Vacations WHERE GuildId = {Id(guildId)} AND LastDay >= {Day(from)} AND FirstDay <= {Day(until)} ORDER BY FirstDay, LastDay")
            .ToListAsync(cancellationToken);
        return rows.Select(row => Read(guildId, row)).ToArray();
    }

    public async Task<Vacation?> FindVacationAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<VacationRow>($"SELECT Id, UserId, FirstDay, LastDay, Note FROM Vacations WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}")
            .ToListAsync(cancellationToken);
        return rows is [var row, ..] ? Read(guildId, row) : null;
    }

    public async Task SaveVacationAsync(Vacation vacation, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO Vacations (Id, GuildId, UserId, FirstDay, LastDay, Note)
            VALUES ({vacation.Id.ToString()}, {Id(vacation.GuildId)}, {Id(vacation.UserId)}, {Day(vacation.From)}, {Day(vacation.To)}, {vacation.Note})
            ON CONFLICT (Id) DO UPDATE SET FirstDay = excluded.FirstDay, LastDay = excluded.LastDay, Note = excluded.Note
            """, cancellationToken);
    }

    public async Task RemoveVacationAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM Vacations WHERE GuildId = {Id(guildId)} AND Id = {id.ToString()}", cancellationToken);
    }

    private static Vacation Read(ulong guildId, VacationRow row) =>
        new(Guid.Parse(row.Id), guildId, Number(row.UserId), Date(row.FirstDay), Date(row.LastDay), row.Note);

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Number(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);
    private static string Day(DateOnly value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static DateOnly Date(string value) => DateOnly.ParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture);

    private sealed record CelebrationRow(string Id, string AddedBy, string Name, string? About, long Month, long Day, long? Year);
    private sealed record VacationRow(string Id, string UserId, string FirstDay, string LastDay, string? Note);
}
