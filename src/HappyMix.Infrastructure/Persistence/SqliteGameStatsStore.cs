using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions.Stats;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Stats sharing choices (GameStatsSharing) and fetched cards (GameStatsCache).</summary>
internal sealed class SqliteGameStatsStore(IDbContextFactory<HappyMixDbContext> factory) : IGameStatsStore
{
    public async Task<IReadOnlySet<ulong>> ListSharingAsync(IReadOnlyCollection<ulong> userIds)
    {
        if (userIds.Count == 0)
            return new HashSet<ulong>();
        await using var db = await factory.CreateDbContextAsync();
        string ids = Ids(userIds);
        return (await db.Database.SqlQuery<string>(
                $"SELECT UserId AS Value FROM GameStatsSharing WHERE Share = 1 AND UserId IN (SELECT value FROM json_each({ids}))").ToListAsync())
            .Select(Parse).ToHashSet();
    }

    public async Task<IReadOnlyList<ulong>> ListAllSharingAsync()
    {
        await using var db = await factory.CreateDbContextAsync();
        return (await db.Database.SqlQuery<string>($"SELECT UserId AS Value FROM GameStatsSharing WHERE Share = 1").ToListAsync()).Select(Parse).ToArray();
    }

    public async Task SetSharingAsync(ulong userId, bool share, DateTimeOffset at)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO GameStatsSharing (UserId, Share, ChangedUtc) VALUES ({Id(userId)}, {(share ? 1 : 0)}, {at.ToUnixTimeSeconds()})
            ON CONFLICT (UserId) DO UPDATE SET Share = excluded.Share, ChangedUtc = excluded.ChangedUtc
            """);
    }

    public async Task<IReadOnlyList<CachedStats>> ListCachedAsync(IReadOnlyCollection<ulong> userIds)
    {
        if (userIds.Count == 0)
            return [];
        await using var db = await factory.CreateDbContextAsync();
        string ids = Ids(userIds);
        return (await db.Database.SqlQuery<CacheRow>($"SELECT * FROM GameStatsCache WHERE UserId IN (SELECT value FROM json_each({ids}))").ToListAsync())
            .Where(row => Enum.TryParse<StatsGame>(row.Game, out _) && Enum.TryParse<StatsStatus>(row.Status, out _))
            .Select(row => new CachedStats(Parse(row.UserId), Enum.Parse<StatsGame>(row.Game), Enum.Parse<StatsStatus>(row.Status), row.Payload,
                DateTimeOffset.FromUnixTimeSeconds(row.FetchedUtc), row.Reason)
            {
                SteamId = row.SteamId.Length == 0 ? null : row.SteamId,
                SucceededAt = row.SucceededUtc is { } succeeded ? DateTimeOffset.FromUnixTimeSeconds(succeeded) : null
            })
            .ToArray();
    }

    public async Task SaveCachedAsync(CachedStats stats)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO GameStatsCache (UserId, SteamId, Game, Status, Payload, FetchedUtc, Reason, SucceededUtc)
            VALUES ({Id(stats.UserId)}, {stats.SteamId ?? ""}, {stats.Game.ToString()}, {stats.Status.ToString()}, {stats.Payload}, {stats.FetchedAt.ToUnixTimeSeconds()}, {stats.Reason},
                {stats.SucceededAt?.ToUnixTimeSeconds()})
            ON CONFLICT (UserId, SteamId, Game) DO UPDATE SET Status = excluded.Status, Payload = excluded.Payload, FetchedUtc = excluded.FetchedUtc,
                Reason = excluded.Reason, SucceededUtc = excluded.SucceededUtc
            """);
    }

    public async Task RemoveCachedAsync(ulong userId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string user = Id(userId);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM GameStatsCache WHERE UserId = {user}");
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM FaceitMatches WHERE UserId = {user}");
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM FaceitReadings WHERE UserId = {user}");
    }

    public async Task RemoveCachedAsync(ulong userId, string steamId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string user = Id(userId);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM GameStatsCache WHERE UserId = {user} AND SteamId = {steamId}");
        await RemoveFaceitMatchesAsync(userId, steamId);
    }

    public async Task SaveFaceitMatchesAsync(IReadOnlyCollection<FaceitMatch> matches)
    {
        if (matches.Count == 0)
            return;
        await using var db = await factory.CreateDbContextAsync();
        await using var transaction = await db.Database.BeginTransactionAsync();
        // The card goes when someone stops sharing or hides the account, also while matches are on their way.
        foreach (var match in matches)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT OR IGNORE INTO FaceitMatches (UserId, SteamId, MatchId, Round, FinishedUtc, Won, Map, Kills, Deaths, Assists, KillDeath, Adr, Headshots, Rounds, OurScore, TheirScore)
                SELECT {Id(match.UserId)}, {match.SteamId}, {match.MatchId}, {match.Round}, {match.FinishedAt.ToUnixTimeSeconds()}, {(match.Won ? 1 : 0)}, {match.Map},
                    {match.Kills}, {match.Deaths}, {match.Assists}, {match.KillDeath}, {match.Adr}, {match.Headshots}, {match.Rounds}, {match.OurScore}, {match.TheirScore}
                WHERE EXISTS (SELECT 1 FROM GameStatsCache WHERE UserId = {Id(match.UserId)} AND SteamId = {match.SteamId} AND Game = 'Cs2')
                """);
        await transaction.CommitAsync();
    }

    public async Task<IReadOnlyList<FaceitMatch>> ListFaceitMatchesAsync(IReadOnlyCollection<ulong> userIds, DateTimeOffset from, DateTimeOffset until)
    {
        if (userIds.Count == 0)
            return [];
        await using var db = await factory.CreateDbContextAsync();
        string ids = Ids(userIds);
        long first = from.ToUnixTimeSeconds(), end = until.ToUnixTimeSeconds();
        return (await db.Database.SqlQuery<FaceitRow>(
                $"SELECT * FROM FaceitMatches WHERE UserId IN (SELECT value FROM json_each({ids})) AND FinishedUtc >= {first} AND FinishedUtc < {end}").ToListAsync())
            .Select(row => new FaceitMatch(Parse(row.UserId), row.SteamId, row.MatchId, (int)row.Round, DateTimeOffset.FromUnixTimeSeconds(row.FinishedUtc), row.Won == 1, row.Map,
                (int)row.Kills, (int)row.Deaths, (int)row.Assists, row.KillDeath, row.Adr, row.Headshots, (int?)row.Rounds, (int?)row.OurScore, (int?)row.TheirScore)).ToArray();
    }

    public async Task<IReadOnlyList<int>> CountFaceitMatchesAsync(IReadOnlyCollection<ulong> userIds, IReadOnlyList<(DateTimeOffset From, DateTimeOffset Until)> spans)
    {
        var counts = new int[spans.Count];
        if (userIds.Count == 0 || spans.Count == 0)
            return counts;
        await using var db = await factory.CreateDbContextAsync();
        string ids = Ids(userIds), times = JsonSerializer.Serialize(spans.Select(span => new[] { span.From.ToUnixTimeSeconds(), span.Until.ToUnixTimeSeconds() }));
        var rows = await db.Database.SqlQuery<CountRow>($"""
            SELECT span.key AS Span, COUNT(*) AS Matches FROM json_each({times}) AS span
            JOIN FaceitMatches ON UserId IN (SELECT value FROM json_each({ids})) AND FinishedUtc >= json_extract(span.value, '$[0]') AND FinishedUtc < json_extract(span.value, '$[1]')
            GROUP BY span.key
            """).ToListAsync();
        foreach (var row in rows)
            counts[row.Span] = (int)row.Matches;
        return counts;
    }

    public async Task<IReadOnlyList<FaceitReading>> ListFaceitReadingsAsync(IReadOnlyCollection<ulong> userIds)
    {
        if (userIds.Count == 0)
            return [];
        await using var db = await factory.CreateDbContextAsync();
        string ids = Ids(userIds);
        static DateTimeOffset? At(long? seconds) => seconds is { } value ? DateTimeOffset.FromUnixTimeSeconds(value) : null;
        return (await db.Database.SqlQuery<ReadingRow>($"SELECT * FROM FaceitReadings WHERE UserId IN (SELECT value FROM json_each({ids}))").ToListAsync())
            .Select(row => new FaceitReading(Parse(row.UserId), row.SteamId, row.FaceitId, DateTimeOffset.FromUnixTimeSeconds(row.CheckedUtc), (int)row.Total,
                At(row.NewestUtc), At(row.OldestUtc), row.Whole == 1)).ToArray();
    }

    public async Task SaveFaceitReadingAsync(FaceitReading reading)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO FaceitReadings (UserId, SteamId, FaceitId, CheckedUtc, Total, NewestUtc, OldestUtc, Whole)
            SELECT {Id(reading.UserId)}, {reading.SteamId}, {reading.FaceitId}, {reading.CheckedAt.ToUnixTimeSeconds()}, {reading.Total}, {reading.NewestAt?.ToUnixTimeSeconds()},
                {reading.OldestAt?.ToUnixTimeSeconds()}, {(reading.Whole ? 1 : 0)}
            WHERE EXISTS (SELECT 1 FROM GameStatsCache WHERE UserId = {Id(reading.UserId)} AND SteamId = {reading.SteamId} AND Game = 'Cs2')
            """);
    }

    public async Task RemoveFaceitMatchesAsync(ulong userId, string steamId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string user = Id(userId);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM FaceitMatches WHERE UserId = {user} AND SteamId = {steamId}");
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM FaceitReadings WHERE UserId = {user} AND SteamId = {steamId}");
    }

    public async Task SaveMatchesAsync(IReadOnlyCollection<PlayerMatch> matches)
    {
        if (matches.Count == 0)
            return;
        await using var db = await factory.CreateDbContextAsync();
        await using var transaction = await db.Database.BeginTransactionAsync();
        foreach (var match in matches)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO PlayerMatches (UserId, Game, MatchId, StartedUtc, Duration, Won, Pick, Image, Kills, Deaths, Assists, Headshots, Score, Kind)
                VALUES ({Id(match.UserId)}, {match.Game.ToString()}, {match.MatchId}, {match.StartedAt.ToUnixTimeSeconds()}, {match.DurationSeconds},
                    {(match.Won ? 1 : 0)}, {match.Pick}, {match.Image}, {match.Kills}, {match.Deaths}, {match.Assists}, {match.Headshots}, {match.Score}, {match.Kind})
                ON CONFLICT (UserId, Game, MatchId) DO UPDATE SET Kind = COALESCE(PlayerMatches.Kind, excluded.Kind)
                """);
        await transaction.CommitAsync();
    }

    public async Task<IReadOnlyList<PlayerMatch>> ListMatchesAsync(IReadOnlyCollection<ulong> userIds, DateTimeOffset since)
    {
        if (userIds.Count == 0)
            return [];
        await using var db = await factory.CreateDbContextAsync();
        string ids = Ids(userIds);
        long from = since.ToUnixTimeSeconds();
        return (await db.Database.SqlQuery<MatchRow>(
                $"SELECT * FROM PlayerMatches WHERE StartedUtc >= {from} AND UserId IN (SELECT value FROM json_each({ids}))").ToListAsync())
            .Where(row => Enum.TryParse<StatsGame>(row.Game, out _))
            .Select(row => new PlayerMatch(Parse(row.UserId), Enum.Parse<StatsGame>(row.Game), row.MatchId, DateTimeOffset.FromUnixTimeSeconds(row.StartedUtc),
                (int)row.Duration, row.Won == 1, row.Pick, row.Image, (int)row.Kills, (int)row.Deaths, (int)row.Assists, row.Headshots, row.Score, row.Kind))
            .ToArray();
    }

    public async Task<DateTimeOffset?> MatchesFetchedAtAsync(ulong userId, StatsGame game)
    {
        await using var db = await factory.CreateDbContextAsync();
        string user = Id(userId), kind = game.ToString();
        var at = await db.Database.SqlQuery<long>($"SELECT FetchedUtc AS Value FROM MatchFetches WHERE UserId = {user} AND Game = {kind}").ToListAsync();
        return at.Count > 0 ? DateTimeOffset.FromUnixTimeSeconds(at[0]) : null;
    }

    public async Task SetMatchesFetchedAtAsync(ulong userId, StatsGame game, DateTimeOffset at)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO MatchFetches (UserId, Game, FetchedUtc) VALUES ({Id(userId)}, {game.ToString()}, {at.ToUnixTimeSeconds()})
            ON CONFLICT (UserId, Game) DO UPDATE SET FetchedUtc = excluded.FetchedUtc
            """);
    }

    public async Task RemoveMatchesAsync(ulong userId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string user = Id(userId);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PlayerMatches WHERE UserId = {user}");
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM MatchFetches WHERE UserId = {user}");
    }

    public async Task PruneMatchesAsync(DateTimeOffset before)
    {
        await using var db = await factory.CreateDbContextAsync();
        long at = before.ToUnixTimeSeconds();
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM PlayerMatches WHERE StartedUtc < {at}");
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM GroupRecaps WHERE HandledUtc < {at}");
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM MatchDetails WHERE StartedUtc < {at}");
    }

    public async Task<IReadOnlyDictionary<(StatsGame Game, string MatchId), MatchDetail>> ListMatchDetailsAsync(IReadOnlyCollection<(StatsGame Game, string MatchId)> matches)
    {
        var found = new Dictionary<(StatsGame, string), MatchDetail>();
        if (matches.Count == 0)
            return found;
        await using var db = await factory.CreateDbContextAsync();
        string keys = JsonSerializer.Serialize(matches.Select(match => match.Game + ":" + match.MatchId).Distinct());
        var rows = await db.Database.SqlQuery<DetailRow>(
            $"SELECT Game, MatchId, Payload FROM MatchDetails WHERE Game || ':' || MatchId IN (SELECT value FROM json_each({keys}))").ToListAsync();
        foreach (var row in rows)
            if (Enum.TryParse<StatsGame>(row.Game, out var game) && Read(row.Payload) is { } detail)
                found[(game, row.MatchId)] = detail;
        return found;
    }

    public async Task SaveMatchDetailAsync(MatchDetail detail, DateTimeOffset startedAt, DateTimeOffset at)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO MatchDetails (Game, MatchId, StartedUtc, Payload, FetchedUtc)
            VALUES ({detail.Game.ToString()}, {detail.MatchId}, {startedAt.ToUnixTimeSeconds()}, {JsonSerializer.Serialize(detail)}, {at.ToUnixTimeSeconds()})
            ON CONFLICT (Game, MatchId) DO UPDATE SET Payload = excluded.Payload, FetchedUtc = excluded.FetchedUtc
            """);
    }

    /// <summary>A saved match; null when it was written by a version whose shape can't be read any more.</summary>
    private static MatchDetail? Read(string payload)
    {
        try
        {
            return JsonSerializer.Deserialize<MatchDetail>(payload);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public async Task<bool> MarkRecapAsync(ulong guildId, Guid groupId, StatsGame game, string matchId, DateTimeOffset at)
    {
        await using var db = await factory.CreateDbContextAsync();
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO GroupRecaps (GuildId, GroupId, Game, MatchId, HandledUtc)
            VALUES ({Id(guildId)}, {groupId.ToString()}, {game.ToString()}, {matchId}, {at.ToUnixTimeSeconds()})
            """) > 0;
    }

    public async Task<bool> GetRecapChannelAsync(ulong guildId, Guid groupId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string guild = Id(guildId), group = groupId.ToString();
        return await db.Database.SqlQuery<long>($"SELECT PostInChannel AS Value FROM RecapChannels WHERE GuildId = {guild} AND GroupId = {group}")
            .SingleOrDefaultAsync() == 1;
    }

    public async Task SetRecapChannelAsync(ulong guildId, Guid groupId, bool post)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO RecapChannels (GuildId, GroupId, PostInChannel) VALUES ({Id(guildId)}, {groupId.ToString()}, {(post ? 1 : 0)})
            ON CONFLICT (GuildId, GroupId) DO UPDATE SET PostInChannel = excluded.PostInChannel
            """);
    }

    public async Task<bool> GetDigestChannelAsync(ulong guildId, Guid groupId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string guild = Id(guildId), group = groupId.ToString();
        return await db.Database.SqlQuery<long>($"SELECT PostDigest AS Value FROM DigestChannels WHERE GuildId = {guild} AND GroupId = {group}")
            .SingleOrDefaultAsync() == 1;
    }

    public async Task SetDigestChannelAsync(ulong guildId, Guid groupId, bool post)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO DigestChannels (GuildId, GroupId, PostDigest) VALUES ({Id(guildId)}, {groupId.ToString()}, {(post ? 1 : 0)})
            ON CONFLICT (GuildId, GroupId) DO UPDATE SET PostDigest = excluded.PostDigest
            """);
    }

    public async Task<bool> MarkDigestAsync(ulong guildId, Guid groupId, DateOnly weekStart)
    {
        await using var db = await factory.CreateDbContextAsync();
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR IGNORE INTO GroupDigests (GuildId, GroupId, WeekStart)
            VALUES ({Id(guildId)}, {groupId.ToString()}, {weekStart.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)})
            """) > 0;
    }

    private static string Ids(IEnumerable<ulong> userIds) => JsonSerializer.Serialize(userIds.Select(Id).Distinct());
    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);
    private static ulong Parse(string value) => ulong.Parse(value, CultureInfo.InvariantCulture);

    private sealed record MatchRow(string UserId, string Game, string MatchId, long StartedUtc, long Duration, long Won, string? Pick, string? Image,
        long Kills, long Deaths, long Assists, double? Headshots, string? Score, string? Kind);
    private sealed record FaceitRow(string UserId, string SteamId, string MatchId, long Round, long FinishedUtc, long Won, string? Map, long Kills, long Deaths, long Assists,
        double? KillDeath, double? Adr, double? Headshots, long? Rounds, long? OurScore, long? TheirScore);
    private sealed record ReadingRow(string UserId, string SteamId, string FaceitId, long CheckedUtc, long Total, long? NewestUtc, long? OldestUtc, long Whole);
    private sealed record CountRow(long Span, long Matches);
    private sealed record DetailRow(string Game, string MatchId, string Payload);
    private sealed record CacheRow(string UserId, string SteamId, string Game, string Status, string? Payload, long FetchedUtc, string? Reason, long? SucceededUtc);
}
