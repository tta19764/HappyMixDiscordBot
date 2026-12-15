using System.Globalization;
using HappyMix.Application.Abstractions.Players;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Riot account links in the RiotAccounts table (see migration AddRiotAccounts).</summary>
internal sealed class SqliteRiotAccountStore(IDbContextFactory<HappyMixDbContext> factory) : IRiotAccountStore
{
    public async Task<IReadOnlyList<RiotAccount>> ListAsync(ulong userId)
    {
        await using var db = await factory.CreateDbContextAsync();
        string user = Id(userId);
        return (await db.Database.SqlQuery<RiotRow>($"SELECT * FROM RiotAccounts WHERE UserId = {user} ORDER BY IsMain DESC, LinkedUtc, Puuid")
            .ToListAsync()).Select(ToAccount).ToArray();
    }

    public async Task<RiotAccount?> FindOwnerAsync(string puuid)
    {
        await using var db = await factory.CreateDbContextAsync();
        var row = await db.Database.SqlQuery<RiotRow>($"SELECT * FROM RiotAccounts WHERE Puuid = {puuid}").FirstOrDefaultAsync();
        return row is null ? null : ToAccount(row);
    }

    public async Task SaveAsync(RiotAccount account)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO RiotAccounts (UserId, Puuid, GameName, TagLine, Region, LinkedUtc, IsMain, ShowStats, Label)
            VALUES ({Id(account.UserId)}, {account.Puuid}, {account.GameName}, {account.TagLine}, {account.Region}, {account.LinkedAt.ToUnixTimeSeconds()},
                {(account.IsMain ? 1 : 0)}, {(account.ShowStats ? 1 : 0)}, {account.Label})
            ON CONFLICT (UserId, Puuid) DO UPDATE SET GameName = excluded.GameName, TagLine = excluded.TagLine, Region = excluded.Region,
                IsMain = excluded.IsMain, ShowStats = excluded.ShowStats, Label = excluded.Label
            """);
    }

    public async Task RemoveAsync(ulong userId, string puuid)
    {
        await using var db = await factory.CreateDbContextAsync();
        await using var transaction = await db.Database.BeginTransactionAsync();
        string user = Id(userId);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM RiotAccounts WHERE UserId = {user} AND Puuid = {puuid}");
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE RiotAccounts SET IsMain = 1 WHERE UserId = {user} AND NOT EXISTS (SELECT 1 FROM RiotAccounts WHERE UserId = {user} AND IsMain = 1)
                AND Puuid = (SELECT Puuid FROM RiotAccounts WHERE UserId = {user} ORDER BY LinkedUtc, Puuid LIMIT 1)
            """);
        await transaction.CommitAsync();
    }

    public async Task SetMainAsync(ulong userId, string puuid)
    {
        await using var db = await factory.CreateDbContextAsync();
        string user = Id(userId);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE RiotAccounts SET IsMain = CASE WHEN Puuid = {puuid} THEN 1 ELSE 0 END
            WHERE UserId = {user} AND EXISTS (SELECT 1 FROM RiotAccounts WHERE UserId = {user} AND Puuid = {puuid})
            """);
    }

    public async Task<IReadOnlyDictionary<string, HappyMix.Application.Abstractions.Stats.LolAramCheck>> ListAramAsync(IReadOnlyCollection<string> puuids)
    {
        if (puuids.Count == 0)
            return new Dictionary<string, HappyMix.Application.Abstractions.Stats.LolAramCheck>();
        await using var db = await factory.CreateDbContextAsync();
        string list = System.Text.Json.JsonSerializer.Serialize(puuids.Distinct(StringComparer.Ordinal));
        return (await db.Database.SqlQuery<AramRow>($"SELECT * FROM LolAramChecks WHERE Puuid IN (SELECT value FROM json_each({list}))").ToListAsync())
            .ToDictionary(row => row.Puuid, row => new HappyMix.Application.Abstractions.Stats.LolAramCheck(row.Puuid, (int)row.AramGames,
                DateTimeOffset.FromUnixTimeSeconds(row.CheckedUtc)), StringComparer.Ordinal);
    }

    public async Task SaveAramAsync(HappyMix.Application.Abstractions.Stats.LolAramCheck check)
    {
        await using var db = await factory.CreateDbContextAsync();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO LolAramChecks (Puuid, AramGames, CheckedUtc) VALUES ({check.Puuid}, {check.AramGames}, {check.CheckedAt.ToUnixTimeSeconds()})
            ON CONFLICT (Puuid) DO UPDATE SET AramGames = excluded.AramGames, CheckedUtc = excluded.CheckedUtc
            """);
    }

    public async Task<int> CountAramChecksAsync(DateTimeOffset since)
    {
        await using var db = await factory.CreateDbContextAsync();
        long from = since.ToUnixTimeSeconds();
        return await db.Database.SqlQuery<int>($"SELECT COUNT(*) AS Value FROM LolAramChecks WHERE CheckedUtc >= {from}").SingleAsync();
    }

    private sealed record AramRow(string Puuid, long AramGames, long CheckedUtc);

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private static RiotAccount ToAccount(RiotRow row) => new(ulong.Parse(row.UserId, CultureInfo.InvariantCulture), row.Puuid, row.GameName, row.TagLine,
        row.Region, DateTimeOffset.FromUnixTimeSeconds(row.LinkedUtc))
    {
        IsMain = row.IsMain != 0,
        ShowStats = row.ShowStats != 0,
        Label = row.Label
    };

    private sealed record RiotRow(string UserId, string Puuid, string GameName, string TagLine, string Region, long LinkedUtc, long IsMain, long ShowStats,
        string? Label);
}
