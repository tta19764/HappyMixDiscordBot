using System.Globalization;
using HappyMix.Application.Abstractions.Activity;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Activity counts per server, member, channel and UTC day (ActivityDaily) and when tracking started (ActivityGuilds).</summary>
internal sealed class SqliteActivityStore(IDbContextFactory<HappyMixDbContext> factory) : IActivityStore
{
    public async Task StartAsync(ulong guildId, DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT OR IGNORE INTO ActivityGuilds (GuildId, StartedUtc) VALUES ({Id(guildId)}, {now.ToUnixTimeSeconds()})", cancellationToken);
    }

    public async Task<DateTimeOffset?> TrackingSinceAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<long>($"SELECT StartedUtc AS Value FROM ActivityGuilds WHERE GuildId = {Id(guildId)}")
            .ToListAsync(cancellationToken);
        return rows.Count == 0 ? null : DateTimeOffset.FromUnixTimeSeconds(rows[0]);
    }

    public async Task AddVoiceAsync(ulong guildId, ulong userId, ulong channelId, DateTimeOffset from, DateTimeOffset until,
        CancellationToken cancellationToken = default)
    {
        if (until <= from)
            return;
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO VoiceLast (GuildId, UserId, JoinedUtc, SeenUtc) VALUES ({Id(guildId)}, {Id(userId)}, NULL, {until.ToUnixTimeSeconds()})
            ON CONFLICT (GuildId, UserId) DO UPDATE SET SeenUtc = MAX(COALESCE(SeenUtc, 0), excluded.SeenUtc)
            """, cancellationToken);
        var at = from.ToUniversalTime();
        while (at < until)
        {
            var midnight = new DateTimeOffset(at.UtcDateTime.Date.AddDays(1), TimeSpan.Zero);
            var stop = midnight < until ? midnight : until;
            long seconds = (long)Math.Round((stop - at).TotalSeconds);
            if (seconds > 0)
                await UpsertAsync(db, guildId, userId, channelId, DateOnly.FromDateTime(at.UtcDateTime), seconds, 0, stop, cancellationToken);
            at = stop;
        }
    }

    public async Task AddChannelVoiceAsync(ulong guildId, ulong channelId, DateTimeOffset from, DateTimeOffset until,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        foreach (var (day, seconds, stop) in Split(from, until))
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO ActivityChannelDaily (GuildId, ChannelId, Day, VoiceSeconds, LastUtc)
                VALUES ({Id(guildId)}, {Id(channelId)}, {day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}, {seconds}, {stop.ToUnixTimeSeconds()})
                ON CONFLICT (GuildId, ChannelId, Day) DO UPDATE SET
                    VoiceSeconds = VoiceSeconds + excluded.VoiceSeconds, LastUtc = MAX(LastUtc, excluded.LastUtc)
                """, cancellationToken);
    }

    /// <summary>A stretch of time cut at UTC midnights: each day's whole seconds and where that piece ends.</summary>
    private static IEnumerable<(DateOnly Day, long Seconds, DateTimeOffset Stop)> Split(DateTimeOffset from, DateTimeOffset until)
    {
        var at = from.ToUniversalTime();
        while (at < until)
        {
            var midnight = new DateTimeOffset(at.UtcDateTime.Date.AddDays(1), TimeSpan.Zero);
            var stop = midnight < until ? midnight : until.ToUniversalTime();
            long seconds = (long)Math.Round((stop - at).TotalSeconds);
            if (seconds > 0)
                yield return (DateOnly.FromDateTime(at.UtcDateTime), seconds, stop);
            at = stop;
        }
    }

    public async Task AddMutedAsync(ulong guildId, ulong userId, ulong channelId, DateTimeOffset from, DateTimeOffset until,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        foreach (var (day, seconds, stop) in Split(from, until))
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO ActivityDaily (GuildId, UserId, ChannelId, Day, VoiceSeconds, Messages, LastUtc, MutedSeconds)
                VALUES ({Id(guildId)}, {Id(userId)}, {Id(channelId)}, {day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}, 0, 0, {stop.ToUnixTimeSeconds()}, {seconds})
                ON CONFLICT (GuildId, UserId, ChannelId, Day) DO UPDATE SET
                    MutedSeconds = MutedSeconds + excluded.MutedSeconds, LastUtc = MAX(LastUtc, excluded.LastUtc)
                """, cancellationToken);
    }

    public async Task AddMessageAsync(ulong guildId, ulong userId, ulong channelId, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await UpsertAsync(db, guildId, userId, channelId, DateOnly.FromDateTime(at.UtcDateTime), 0, 1, at, cancellationToken);
    }

    private static Task<int> UpsertAsync(HappyMixDbContext db, ulong guildId, ulong userId, ulong channelId, DateOnly day, long seconds, int messages,
        DateTimeOffset last, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO ActivityDaily (GuildId, UserId, ChannelId, Day, VoiceSeconds, Messages, LastUtc)
            VALUES ({Id(guildId)}, {Id(userId)}, {Id(channelId)}, {day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}, {seconds}, {messages}, {last.ToUnixTimeSeconds()})
            ON CONFLICT (GuildId, UserId, ChannelId, Day) DO UPDATE SET
                VoiceSeconds = VoiceSeconds + excluded.VoiceSeconds,
                Messages = Messages + excluded.Messages,
                LastUtc = MAX(LastUtc, excluded.LastUtc)
            """, cancellationToken);

    public async Task<IReadOnlyList<ActivityTotal>> MembersAsync(ulong guildId, DateTimeOffset? since, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string from = Day(since);
        var rows = await db.Database.SqlQuery<TotalRow>($"""
            SELECT UserId AS Id,
                   SUM(CASE WHEN Day >= {from} THEN VoiceSeconds ELSE 0 END) AS VoiceSeconds,
                   SUM(CASE WHEN Day >= {from} THEN Messages ELSE 0 END) AS Messages,
                   MAX(LastUtc) AS LastUtc,
                   SUM(CASE WHEN Day >= {from} THEN MutedSeconds ELSE 0 END) AS MutedSeconds
            FROM ActivityDaily WHERE GuildId = {Id(guildId)} GROUP BY UserId
            """).ToListAsync(cancellationToken);
        return Totals(rows);
    }

    public async Task VoiceJoinedAsync(ulong guildId, ulong userId, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        long seconds = at.ToUnixTimeSeconds();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO VoiceLast (GuildId, UserId, JoinedUtc, SeenUtc) VALUES ({Id(guildId)}, {Id(userId)}, {seconds}, {seconds})
            ON CONFLICT (GuildId, UserId) DO UPDATE SET JoinedUtc = excluded.JoinedUtc, SeenUtc = MAX(COALESCE(SeenUtc, 0), excluded.SeenUtc)
            """, cancellationToken);
    }

    public async Task<IReadOnlyDictionary<ulong, LastVoice>> LastVoiceAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<VoiceLastRow>($"SELECT UserId, JoinedUtc, SeenUtc FROM VoiceLast WHERE GuildId = {Id(guildId)}")
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(row => ulong.Parse(row.UserId, CultureInfo.InvariantCulture),
            row => new LastVoice(row.JoinedUtc is { } joined ? DateTimeOffset.FromUnixTimeSeconds(joined) : null,
                row.SeenUtc is { } seen ? DateTimeOffset.FromUnixTimeSeconds(seen) : null));
    }

    public async Task<IReadOnlyList<ActivityTotal>> ChannelsAsync(ulong guildId, DateTimeOffset? since, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string from = Day(since);
        // Voice from ActivityChannelDaily (time with anyone in the channel), messages from ActivityDaily.
        var rows = await db.Database.SqlQuery<TotalRow>($"""
            SELECT Id, SUM(VoiceSeconds) AS VoiceSeconds, SUM(Messages) AS Messages, MAX(LastUtc) AS LastUtc, 0 AS MutedSeconds FROM (
                SELECT ChannelId AS Id, SUM(CASE WHEN Day >= {from} THEN VoiceSeconds ELSE 0 END) AS VoiceSeconds, 0 AS Messages, MAX(LastUtc) AS LastUtc
                FROM ActivityChannelDaily WHERE GuildId = {Id(guildId)} GROUP BY ChannelId
                UNION ALL
                SELECT ChannelId, 0, SUM(CASE WHEN Day >= {from} THEN Messages ELSE 0 END), MAX(LastUtc)
                FROM ActivityDaily WHERE GuildId = {Id(guildId)} GROUP BY ChannelId)
            GROUP BY Id
            """).ToListAsync(cancellationToken);
        return Totals(rows);
    }

    private static ActivityTotal[] Totals(List<TotalRow> rows) =>
        rows.Select(row => new ActivityTotal(ulong.Parse(row.Id, CultureInfo.InvariantCulture), row.VoiceSeconds, (int)row.Messages,
            row.LastUtc > 0 ? DateTimeOffset.FromUnixTimeSeconds(row.LastUtc) : null, row.MutedSeconds)).ToArray();

    public async Task<IReadOnlyList<ActivityDay>> DaysAsync(ulong guildId, DateTimeOffset since, IReadOnlyCollection<ulong>? bots = null,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string from = Day(since);
        string botIds = System.Text.Json.JsonSerializer.Serialize((bots ?? []).Select(Id));
        var rows = await db.Database.SqlQuery<DayRow>($"""
            SELECT Day, SUM(VoiceSeconds) AS VoiceSeconds, SUM(Messages) AS Messages, COUNT(DISTINCT UserId) AS People,
                   SUM(MutedSeconds) AS MutedSeconds,
                   SUM(CASE WHEN UserId IN (SELECT value FROM json_each({botIds})) THEN Messages ELSE 0 END) AS BotMessages
            FROM ActivityDaily WHERE GuildId = {Id(guildId)} AND Day >= {from} GROUP BY Day ORDER BY Day
            """).ToListAsync(cancellationToken);
        return Days(rows);
    }

    public async Task<IReadOnlyList<ActivityTotal>> MemberChannelsAsync(ulong guildId, ulong userId, DateTimeOffset? since,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string from = Day(since);
        var rows = await db.Database.SqlQuery<TotalRow>($"""
            SELECT ChannelId AS Id, SUM(VoiceSeconds) AS VoiceSeconds, SUM(Messages) AS Messages, MAX(LastUtc) AS LastUtc,
                   SUM(MutedSeconds) AS MutedSeconds
            FROM ActivityDaily WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND Day >= {from} GROUP BY ChannelId
            """).ToListAsync(cancellationToken);
        return Totals(rows);
    }

    public async Task<IReadOnlyList<ActivityDay>> MemberDaysAsync(ulong guildId, ulong userId, DateTimeOffset since,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string from = Day(since);
        var rows = await db.Database.SqlQuery<DayRow>($"""
            SELECT Day, SUM(VoiceSeconds) AS VoiceSeconds, SUM(Messages) AS Messages, 1 AS People, SUM(MutedSeconds) AS MutedSeconds, 0 AS BotMessages
            FROM ActivityDaily WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND Day >= {from} GROUP BY Day ORDER BY Day
            """).ToListAsync(cancellationToken);
        return Days(rows);
    }

    private static ActivityDay[] Days(IEnumerable<DayRow> rows) => rows.Select(row => new ActivityDay(
        DateOnly.ParseExact(row.Day, "yyyy-MM-dd", CultureInfo.InvariantCulture), row.VoiceSeconds, (int)row.Messages, (int)row.People,
        Math.Min(row.MutedSeconds, row.VoiceSeconds), (int)Math.Min(row.BotMessages, row.Messages))).ToArray();

    public async Task ForgetMemberAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM ActivityDaily WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}", cancellationToken);
    }

    public async Task ForgetChannelsAsync(ulong guildId, IReadOnlyCollection<ulong> channelIds, CancellationToken cancellationToken = default)
    {
        if (channelIds.Count == 0)
            return;
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string ids = System.Text.Json.JsonSerializer.Serialize(channelIds.Select(Id));
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM ActivityDaily WHERE GuildId = {Id(guildId)} AND ChannelId IN (SELECT value FROM json_each({ids}))", cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"DELETE FROM ActivityChannelDaily WHERE GuildId = {Id(guildId)} AND ChannelId IN (SELECT value FROM json_each({ids}))", cancellationToken);
    }

    private static string Day(DateTimeOffset? at) =>
        at is { } value ? value.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "0000-00-00";

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record VoiceLastRow(string UserId, long? JoinedUtc, long? SeenUtc);

    private sealed record TotalRow(string Id, long VoiceSeconds, long Messages, long LastUtc, long MutedSeconds);

    private sealed record DayRow(string Day, long VoiceSeconds, long Messages, long People, long MutedSeconds, long BotMessages);
}
