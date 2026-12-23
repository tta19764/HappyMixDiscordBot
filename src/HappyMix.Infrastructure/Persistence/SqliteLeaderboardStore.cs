using System.Globalization;
using HappyMix.Application.Abstractions.Activity;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Game time per day (GameDaily) and weekly titles (MemberTitles).</summary>
internal sealed class SqliteLeaderboardStore(IDbContextFactory<HappyMixDbContext> factory) : ILeaderboardStore
{
    public async Task AddGameTimeAsync(ulong userId, string game, DateTimeOffset started, DateTimeOffset ended, int sources = 0, CancellationToken cancellationToken = default)
    {
        if (ended <= started)
            return;
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string user = Id(userId);
        for (var from = started.ToUniversalTime(); from < ended;)
        {
            var nextDay = new DateTimeOffset(from.UtcDateTime.Date.AddDays(1), TimeSpan.Zero);
            var to = nextDay < ended ? nextDay : ended;
            long seconds = (long)(to - from).TotalSeconds;
            string day = Day(DateOnly.FromDateTime(from.UtcDateTime));
            if (seconds > 0)
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO GameDaily (UserId, Day, Game, Seconds, Sources) VALUES ({user}, {day}, {game}, {seconds}, {sources})
                    ON CONFLICT (UserId, Day, Game) DO UPDATE SET Seconds = Seconds + excluded.Seconds, Sources = Sources | excluded.Sources
                    """, cancellationToken);
            from = to;
        }
    }

    public async Task<IReadOnlyList<GameTime>> GameTimeAsync(IReadOnlyCollection<ulong> userIds, DateOnly? from, CancellationToken cancellationToken = default)
    {
        if (userIds.Count == 0)
            return [];
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var users = userIds.Select(Id).ToHashSet(StringComparer.Ordinal);
        string since = from is { } day ? Day(day) : "";
        var rows = await db.Database.SqlQuery<Row>($"""
            SELECT UserId, Game, SUM(Seconds) AS Seconds FROM GameDaily WHERE Day >= {since} GROUP BY UserId, Game
            """).ToListAsync(cancellationToken);
        return rows.Where(row => users.Contains(row.UserId)).GroupBy(row => row.UserId)
            .Select(member => (member.Key, Seconds: member.Sum(row => row.Seconds), Top: member.MaxBy(row => row.Seconds)))
            .Select(member => new GameTime(ulong.Parse(member.Key, CultureInfo.InvariantCulture), member.Seconds, member.Top?.Game, member.Top?.Seconds ?? 0))
            .ToArray();
    }

    public async Task<IReadOnlyList<GamePlayed>> PlayedAsync(ulong userId, DateOnly? from, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string user = Id(userId), since = from is { } day ? Day(day) : "";
        var rows = await db.Database.SqlQuery<PlayedRow>($"""
            SELECT Game, SUM(Seconds) AS Seconds, MAX(Sources) AS Sources, MAX(Day) AS LastDay, GROUP_CONCAT(Sources) AS AllSources
            FROM GameDaily WHERE UserId = {user} AND Day >= {since} GROUP BY Game ORDER BY Seconds DESC
            """).ToListAsync(cancellationToken);
        return rows.Select(row => new GamePlayed(row.Game, row.Seconds,
            (row.AllSources ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries).Aggregate(0, (all, item) => all | int.Parse(item, CultureInfo.InvariantCulture)),
            DateOnly.ParseExact(row.LastDay, "yyyy-MM-dd", CultureInfo.InvariantCulture))).ToArray();
    }

    public async Task<IReadOnlyList<ServerGame>> ServerGamesAsync(IReadOnlyCollection<ulong> userIds, DateOnly? from, int take,
        CancellationToken cancellationToken = default)
    {
        if (userIds.Count == 0)
            return [];
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var users = userIds.Select(Id).ToHashSet(StringComparer.Ordinal);
        string since = from is { } day ? Day(day) : "";
        var rows = await db.Database.SqlQuery<Row>($"""
            SELECT UserId, Game, SUM(Seconds) AS Seconds FROM GameDaily WHERE Day >= {since} GROUP BY UserId, Game
            """).ToListAsync(cancellationToken);
        // One line per game whatever its spelling ("Dota 2" / "dota 2"), named as most of its time was.
        return rows.Where(row => users.Contains(row.UserId)).GroupBy(row => Key(row.Game))
            .Select(game => new ServerGame(game.GroupBy(row => row.Game).MaxBy(name => name.Sum(row => row.Seconds))!.Key,
                game.Sum(row => row.Seconds), game.Select(row => ulong.Parse(row.UserId, CultureInfo.InvariantCulture)).Distinct().ToArray()))
            .OrderByDescending(game => game.Seconds).Take(take).ToArray();
    }

    public async Task ForgetGameAsync(ulong userId, string game, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string user = Id(userId);
        var games = await db.Database.SqlQuery<string>($"SELECT DISTINCT Game AS Value FROM GameDaily WHERE UserId = {user}").ToListAsync(cancellationToken);
        foreach (string name in games.Where(name => Same(name, game)))
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM GameDaily WHERE UserId = {user} AND Game = {name}", cancellationToken);
    }

    private static bool Same(string left, string right) => Key(left) == Key(right);

    private static string Key(string game) => string.Join(' ', game.Trim().ToLowerInvariant().Split(' ', StringSplitOptions.RemoveEmptyEntries));

    public async Task<bool> AwardAsync(MemberTitle title, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        bool given = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO MemberTitles (GuildId, Kind, WeekStart, UserId, Value, AwardedUtc)
            VALUES ({Id(title.GuildId)}, {title.Kind}, {Day(title.WeekStart)}, {Id(title.UserId)}, {title.Value}, {title.At.ToUnixTimeSeconds()})
            """, cancellationToken) > 0;
        if (given && title.Coins > 0)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO CoinLedger (GuildId, UserId, Amount, Kind, Note, ByUserId, AtUtc)
                VALUES ({Id(title.GuildId)}, {Id(title.UserId)}, {title.Coins}, 'title', {title.Kind}, NULL, {title.At.ToUnixTimeSeconds()})
                """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return given;
    }

    public async Task<IReadOnlyList<MemberTitle>> TitlesAsync(ulong guildId, ulong? userId = null, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = userId is { } id ? Id(id) : "";
        var rows = await db.Database.SqlQuery<TitleRow>($"""
            SELECT GuildId, Kind, WeekStart, UserId, Value, AwardedUtc FROM MemberTitles
            WHERE GuildId = {guild} AND ({user} = '' OR UserId = {user}) ORDER BY WeekStart DESC, Kind
            """).ToListAsync(cancellationToken);
        return rows.Select(row => new MemberTitle(guildId, ulong.Parse(row.UserId, CultureInfo.InvariantCulture), row.Kind,
            DateOnly.ParseExact(row.WeekStart, "yyyy-MM-dd", CultureInfo.InvariantCulture), row.Value,
            DateTimeOffset.FromUnixTimeSeconds(row.AwardedUtc))).ToArray();
    }

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static string Day(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private sealed record Row(string UserId, string Game, long Seconds);
    private sealed record PlayedRow(string Game, long Seconds, long Sources, string LastDay, string? AllSources);
    private sealed record TitleRow(string GuildId, string Kind, string WeekStart, string UserId, string Value, long AwardedUtc);
}
