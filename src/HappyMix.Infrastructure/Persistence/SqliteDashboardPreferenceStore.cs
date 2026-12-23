using System.Globalization;
using HappyMix.Application.Abstractions.Dashboard;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Members' dashboard choices (DashboardPreferences), one row per server, member and key.</summary>
internal sealed class SqliteDashboardPreferenceStore(IDbContextFactory<HappyMixDbContext> factory) : IDashboardPreferenceStore
{
    public async Task<string?> GetAsync(ulong guildId, ulong userId, string key, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<string>(
            $"SELECT Value FROM DashboardPreferences WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND Key = {key}")
            .ToListAsync(cancellationToken)).FirstOrDefault();
    }

    public async Task<IReadOnlyDictionary<ulong, string>> ListAsync(ulong guildId, string key, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<ValueRow>($"SELECT UserId, Value FROM DashboardPreferences WHERE GuildId = {Id(guildId)} AND Key = {key}").ToListAsync(cancellationToken))
            .ToDictionary(row => ulong.Parse(row.UserId, CultureInfo.InvariantCulture), row => row.Value);
    }

    public async Task SaveAsync(ulong guildId, ulong userId, string key, string? value, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        if (value is null)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"DELETE FROM DashboardPreferences WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND Key = {key}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO DashboardPreferences (GuildId, UserId, Key, Value) VALUES ({Id(guildId)}, {Id(userId)}, {key}, {value})
                ON CONFLICT (GuildId, UserId, Key) DO UPDATE SET Value = excluded.Value
                """, cancellationToken);
    }

    private sealed record ValueRow(string UserId, string Value);

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
}
