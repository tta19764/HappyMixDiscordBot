using System.Globalization;
using HappyMix.Application.Abstractions.Activity;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Voice habits in VoiceHours, VoiceWorkHours and VoiceSuggestions.</summary>
internal sealed class SqliteVoiceHabitStore(IDbContextFactory<HappyMixDbContext> factory) : IVoiceHabitStore
{
    public async Task AddMinutesAsync(IReadOnlyList<VoiceMinutes> minutes, CancellationToken cancellationToken = default)
    {
        if (minutes.Count == 0)
            return;
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        foreach (var item in minutes)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO VoiceHours (GuildId, UserId, HourUtc, Minutes) VALUES ({Id(item.GuildId)}, {Id(item.UserId)}, {item.Hour.ToUnixTimeSeconds()}, {item.Minutes})
                ON CONFLICT (GuildId, UserId, HourUtc) DO UPDATE SET Minutes = Minutes + excluded.Minutes
                """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<VoiceMinutes>> MinutesAsync(ulong guildId, IReadOnlyCollection<ulong> userIds, DateTimeOffset since,
        CancellationToken cancellationToken = default)
    {
        if (userIds.Count == 0)
            return [];
        var users = userIds.Select(Id).ToHashSet();
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<HourRow>(
                $"SELECT GuildId, UserId, HourUtc, Minutes FROM VoiceHours WHERE GuildId = {Id(guildId)} AND HourUtc >= {since.ToUnixTimeSeconds()}")
            .ToListAsync(cancellationToken);
        return rows.Where(row => users.Contains(row.UserId))
            .Select(row => new VoiceMinutes(Parse(row.GuildId), Parse(row.UserId), DateTimeOffset.FromUnixTimeSeconds(row.HourUtc), row.Minutes)).ToArray();
    }

    public async Task<IReadOnlyList<(ulong GuildId, ulong UserId)>> MembersAsync(DateTimeOffset since, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<MemberRow>(
                $"SELECT DISTINCT GuildId, UserId FROM VoiceHours WHERE HourUtc >= {since.ToUnixTimeSeconds()}")
            .ToListAsync(cancellationToken);
        return rows.Select(row => (Parse(row.GuildId), Parse(row.UserId))).ToArray();
    }

    public async Task PruneAsync(DateTimeOffset before, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM VoiceHours WHERE HourUtc < {before.ToUnixTimeSeconds()}", cancellationToken);
    }

    public async Task<IReadOnlyList<VoiceWorkHours>> WorkHoursAsync(ulong? guildId, ulong? userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<WorkRow>($"SELECT * FROM VoiceWorkHours").ToListAsync(cancellationToken);
        return rows.Where(row => (guildId is null || row.GuildId == Id(guildId.Value)) && (userId is null || row.UserId == Id(userId.Value)))
            .Select(row => new VoiceWorkHours(Guid.Parse(row.Id, CultureInfo.InvariantCulture), Parse(row.GuildId), Parse(row.UserId), (DayOfWeek)row.Day,
                TimeOnly.FromTimeSpan(TimeSpan.FromMinutes(row.StartMinute % 1440)), TimeOnly.FromTimeSpan(TimeSpan.FromMinutes(row.EndMinute % 1440)), row.TimeZone))
            .OrderBy(hours => hours.Day).ThenBy(hours => hours.Start).ToArray();
    }

    public async Task AddWorkHoursAsync(VoiceWorkHours hours, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO VoiceWorkHours (Id, GuildId, UserId, Day, StartMinute, EndMinute, TimeZone)
            VALUES ({hours.Id.ToString()}, {Id(hours.GuildId)}, {Id(hours.UserId)}, {(int)hours.Day}, {(int)hours.Start.ToTimeSpan().TotalMinutes},
                    {(int)hours.End.ToTimeSpan().TotalMinutes}, {hours.TimeZone})
            """, cancellationToken);
    }

    public async Task<bool> RemoveWorkHoursAsync(ulong guildId, ulong userId, Guid id, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM VoiceWorkHours WHERE Id = {id.ToString()} AND GuildId = {Id(guildId)} AND UserId = {Id(userId)}", cancellationToken) > 0;
    }

    public async Task<VoiceSuggestion?> SuggestionAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var row = (await db.Database.SqlQuery<SuggestionRow>(
                $"SELECT SuggestedUtc, DismissedUtc FROM VoiceSuggestions WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}")
            .ToListAsync(cancellationToken)).FirstOrDefault();
        return row is null ? null : new VoiceSuggestion(guildId, userId, DateTimeOffset.FromUnixTimeSeconds(row.SuggestedUtc),
            row.DismissedUtc is { } dismissed ? DateTimeOffset.FromUnixTimeSeconds(dismissed) : null);
    }

    public async Task SaveSuggestionAsync(VoiceSuggestion suggestion, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO VoiceSuggestions (GuildId, UserId, SuggestedUtc, DismissedUtc)
            VALUES ({Id(suggestion.GuildId)}, {Id(suggestion.UserId)}, {suggestion.SuggestedAt.ToUnixTimeSeconds()}, {suggestion.DismissedAt?.ToUnixTimeSeconds()})
            ON CONFLICT (GuildId, UserId) DO UPDATE SET SuggestedUtc = excluded.SuggestedUtc, DismissedUtc = excluded.DismissedUtc
            """, cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record HourRow(string GuildId, string UserId, long HourUtc, double Minutes);
    private sealed record MemberRow(string GuildId, string UserId);
    private sealed record WorkRow(string Id, string GuildId, string UserId, long Day, long StartMinute, long EndMinute, string TimeZone);
    private sealed record SuggestionRow(long SuggestedUtc, long? DismissedUtc);
}
