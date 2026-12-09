using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Notifications;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Dashboard notices (DashboardNotices) and each member's read position (DashboardNoticeReads).</summary>
internal sealed class SqliteDashboardNoticeStore(IDbContextFactory<HappyMixDbContext> factory) : IDashboardNoticeStore
{
    public async Task<long> AddAsync(ulong guildId, ulong audience, string kind, IReadOnlyList<string> args, string? url, DateTimeOffset at,
        string? key = null, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string json = JsonSerializer.Serialize(args);
        int added = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO DashboardNotices (GuildId, Audience, Kind, Args, Url, CreatedUtc, Key)
            VALUES ({Id(guildId)}, {Id(audience)}, {kind}, {json}, {url}, {at.ToUnixTimeSeconds()}, {key})
            """, cancellationToken);
        if (added == 0)
            return 0;
        return (await db.Database.SqlQuery<long>($"SELECT last_insert_rowid() AS Value").ToListAsync(cancellationToken)).First();
    }

    public async Task<NoticeInbox> InboxAsync(ulong guildId, ulong userId, bool admin, int take, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = Id(userId), everyone = Id(NoticeAudience.Everyone), admins = admin ? Id(NoticeAudience.Admins) : "-";
        long readUpTo = (await db.Database.SqlQuery<long>(
            $"SELECT ReadUpTo AS Value FROM DashboardNoticeReads WHERE GuildId = {guild} AND UserId = {user}").ToListAsync(cancellationToken)).FirstOrDefault();
        var rows = await db.Database.SqlQuery<Row>($"""
            SELECT Id, GuildId, Audience, Kind, Args, Url, CreatedUtc FROM DashboardNotices
            WHERE GuildId = {guild} AND Audience IN ({user}, {everyone}, {admins}) ORDER BY Id DESC LIMIT {take}
            """).ToListAsync(cancellationToken);
        int unread = (int)(await db.Database.SqlQuery<long>($"""
            SELECT COUNT(*) AS Value FROM DashboardNotices WHERE GuildId = {guild} AND Audience IN ({user}, {everyone}, {admins}) AND Id > {readUpTo}
            """).ToListAsync(cancellationToken)).First();
        return new NoticeInbox(rows.Select(row => new DashboardNotice(row.Id, ulong.Parse(row.GuildId, CultureInfo.InvariantCulture),
            ulong.Parse(row.Audience, CultureInfo.InvariantCulture), row.Kind, JsonSerializer.Deserialize<string[]>(row.Args) ?? [], row.Url,
            DateTimeOffset.FromUnixTimeSeconds(row.CreatedUtc))).ToArray(), unread, readUpTo);
    }

    public async Task MarkReadAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO DashboardNoticeReads (GuildId, UserId, ReadUpTo)
            VALUES ({guild}, {Id(userId)}, COALESCE((SELECT MAX(Id) FROM DashboardNotices WHERE GuildId = {guild}), 0))
            ON CONFLICT (GuildId, UserId) DO UPDATE SET ReadUpTo = MAX(ReadUpTo, excluded.ReadUpTo)
            """, cancellationToken);
    }

    public async Task PruneAsync(DateTimeOffset before, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM DashboardNotices WHERE CreatedUtc < {before.ToUnixTimeSeconds()}", cancellationToken);
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record Row(long Id, string GuildId, string Audience, string Kind, string Args, string? Url, long CreatedUtc);
}
