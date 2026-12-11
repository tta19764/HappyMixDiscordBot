using System.Globalization;
using HappyMix.Application.Abstractions.Activity;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Regulars and MembershipSettings.</summary>
internal sealed class SqliteMembershipStore(IDbContextFactory<HappyMixDbContext> factory) : IMembershipStore
{
    public async Task<MembershipSettings> GetSettingsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var row = (await db.Database.SqlQuery<SettingsRow>(
            $"SELECT LeaderboardRegularsOnly, RegularsFirst FROM MembershipSettings WHERE GuildId = {guild}").ToListAsync(cancellationToken)).FirstOrDefault();
        return row is null ? new MembershipSettings(guildId) : new MembershipSettings(guildId, row.LeaderboardRegularsOnly != 0, row.RegularsFirst != 0);
    }

    public async Task SaveSettingsAsync(MembershipSettings settings, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO MembershipSettings (GuildId, LeaderboardRegularsOnly, RegularsFirst)
            VALUES ({Id(settings.GuildId)}, {(settings.LeaderboardRegularsOnly ? 1 : 0)}, {(settings.RegularsFirst ? 1 : 0)})
            ON CONFLICT (GuildId) DO UPDATE SET LeaderboardRegularsOnly = excluded.LeaderboardRegularsOnly, RegularsFirst = excluded.RegularsFirst
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<RegularMark>> ListRegularsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<RegularRow>($"SELECT UserId, MarkedBy, MarkedUtc FROM Regulars WHERE GuildId = {guild}").ToListAsync(cancellationToken))
            .Select(row => new RegularMark(ulong.Parse(row.UserId, CultureInfo.InvariantCulture), ulong.Parse(row.MarkedBy, CultureInfo.InvariantCulture),
                DateTimeOffset.FromUnixTimeSeconds(row.MarkedUtc))).ToArray();
    }

    public async Task<bool> SetRegularAsync(ulong guildId, ulong userId, bool regular, ulong markedBy, DateTimeOffset at,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = Id(userId);
        return regular
            ? await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO Regulars (GuildId, UserId, MarkedBy, MarkedUtc) VALUES ({guild}, {user}, {Id(markedBy)}, {at.ToUnixTimeSeconds()})
                ON CONFLICT (GuildId, UserId) DO NOTHING
                """, cancellationToken) > 0
            : await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM Regulars WHERE GuildId = {guild} AND UserId = {user}", cancellationToken) > 0;
    }

    private static string Id(ulong id) => id.ToString(CultureInfo.InvariantCulture);

    private sealed record SettingsRow(long LeaderboardRegularsOnly, long RegularsFirst);

    private sealed record RegularRow(string UserId, string MarkedBy, long MarkedUtc);
}
