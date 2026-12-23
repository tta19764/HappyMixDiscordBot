using System.Globalization;
using HappyMix.Application.Abstractions.Coins;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>Coins in CoinSettings, CoinLedger (every change; a balance is the sum), CoinPaid, CoinShopRoles, CoinRentals and CoinBets.</summary>
internal sealed class SqliteCoinStore(IDbContextFactory<HappyMixDbContext> factory) : ICoinStore
{
    public async Task<CoinSettings> GetSettingsAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        var row = (await db.Database.SqlQuery<SettingsRow>($"SELECT * FROM CoinSettings WHERE GuildId = {guild}").ToListAsync(cancellationToken)).FirstOrDefault();
        return row is null ? new CoinSettings(guildId) : Settings(row);
    }

    public async Task<IReadOnlyList<CoinSettings>> ListEnabledAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<SettingsRow>($"SELECT * FROM CoinSettings WHERE Enabled = 1").ToListAsync(cancellationToken)).Select(Settings).ToArray();
    }

    public async Task SaveSettingsAsync(CoinSettings settings, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO CoinSettings (GuildId, Enabled, VoicePerHour, PerMessage, MessagesPerDay, PenaltyChannelId, AppealDays, AppealVoteHours, Odds, MaxBookmakerBet, WeeklyTitle)
            VALUES ({Id(settings.GuildId)}, {(settings.Enabled ? 1 : 0)}, {settings.VoicePerHour}, {settings.PerMessage}, {settings.MessagesPerDay}, {Id(settings.PenaltyChannelId)},
                {settings.AppealDays}, {settings.AppealVoteHours}, {settings.Odds}, {settings.MaxBookmakerBet}, {settings.WeeklyTitle})
            ON CONFLICT (GuildId) DO UPDATE SET Enabled = excluded.Enabled, VoicePerHour = excluded.VoicePerHour, PerMessage = excluded.PerMessage,
                MessagesPerDay = excluded.MessagesPerDay, PenaltyChannelId = excluded.PenaltyChannelId,
                AppealDays = excluded.AppealDays, AppealVoteHours = excluded.AppealVoteHours,
                Odds = excluded.Odds, MaxBookmakerBet = excluded.MaxBookmakerBet, WeeklyTitle = excluded.WeeklyTitle
            """, cancellationToken);
    }

    public async Task<long> BalanceAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await BalanceAsync(db, Id(guildId), Id(userId), cancellationToken);
    }

    public async Task<long?> AddAsync(ulong guildId, ulong userId, long amount, string kind, string? note, ulong? by, DateTimeOffset at, bool allowNegative,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = Id(userId);
        string? byId = by is { } actor ? Id(actor) : null;
        // One statement, so two spends at once can't both pass the balance check.
        int added = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO CoinLedger (GuildId, UserId, Amount, Kind, Note, ByUserId, AtUtc)
            SELECT {guild}, {user}, {amount}, {kind}, {note}, {byId}, {at.ToUnixTimeSeconds()}
            WHERE {(allowNegative ? 1 : 0)} = 1 OR (SELECT COALESCE(SUM(Amount), 0) FROM CoinLedger WHERE GuildId = {guild} AND UserId = {user}) + {amount} >= 0
            """, cancellationToken);
        return added == 0 ? null : await BalanceAsync(db, guild, user, cancellationToken);
    }

    public async Task<(long Taken, long Balance)> TakeUpToAsync(ulong guildId, ulong userId, long amount, string kind, string? note, ulong? by,
        DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.OpenConnectionAsync(cancellationToken);
        string guild = Id(guildId), user = Id(userId);
        string? byId = by is { } actor ? Id(actor) : null;
        // One statement: what's taken is worked out from the balance at that moment, so it can't go below zero.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO CoinLedger (GuildId, UserId, Amount, Kind, Note, ByUserId, AtUtc)
            SELECT {guild}, {user}, -MIN({Math.Max(0, amount)}, MAX(COALESCE(SUM(Amount), 0), 0)), {kind}, {note}, {byId}, {at.ToUnixTimeSeconds()}
            FROM CoinLedger WHERE GuildId = {guild} AND UserId = {user}
            """, cancellationToken);
        long taken = -(await db.Database.SqlQuery<long>($"SELECT Amount AS Value FROM CoinLedger WHERE Id = last_insert_rowid()").ToListAsync(cancellationToken)).Single();
        return (taken, await BalanceAsync(db, guild, user, cancellationToken));
    }

    public async Task<IReadOnlyList<CoinTotal>> TotalsAsync(ulong guildId, DateTimeOffset since, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        long from = since.ToUnixTimeSeconds();
        return (await db.Database.SqlQuery<TotalRow>($"""
                SELECT UserId, SUM(Amount) AS Balance,
                       SUM(CASE WHEN AtUtc >= {from} AND Amount > 0 AND Kind IN ('activity', 'title', 'bet-win') THEN Amount ELSE 0 END) AS Earned
                FROM CoinLedger WHERE GuildId = {guild} GROUP BY UserId
                """).ToListAsync(cancellationToken))
            .Select(row => new CoinTotal(Parse(row.UserId), row.Balance, row.Earned)).ToArray();
    }

    public async Task<IReadOnlyList<CoinEntry>> HistoryAsync(ulong guildId, ulong? userId, string? kind, int limit, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        string? user = userId is { } id ? Id(id) : null;
        return (await db.Database.SqlQuery<EntryRow>($"""
                SELECT Id, UserId, Amount, Kind, Note, ByUserId, AtUtc FROM CoinLedger
                WHERE GuildId = {guild} AND ({user} IS NULL OR UserId = {user}) AND ({kind} IS NULL OR Kind = {kind})
                ORDER BY AtUtc DESC, Id DESC LIMIT {limit}
                """).ToListAsync(cancellationToken))
            .Select(row => new CoinEntry(row.Id, Parse(row.UserId), row.Amount, row.Kind, row.Note, row.ByUserId is { } by ? Parse(by) : null,
                DateTimeOffset.FromUnixTimeSeconds(row.AtUtc))).ToArray();
    }

    public async Task<IReadOnlyList<CoinActivity>> ActivityAsync(ulong guildId, DateOnly day, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), date = Day(day);
        return (await db.Database.SqlQuery<ActivityRow>($"""
                SELECT UserId, SUM(MAX(VoiceSeconds - MutedSeconds, 0)) AS VoiceSeconds, SUM(Messages) AS Messages
                FROM ActivityDaily WHERE GuildId = {guild} AND Day = {date} GROUP BY UserId
                """).ToListAsync(cancellationToken))
            .Select(row => new CoinActivity(Parse(row.UserId), row.VoiceSeconds, (int)row.Messages)).ToArray();
    }

    public async Task<IReadOnlyDictionary<ulong, CoinActivity>> PaidAsync(ulong guildId, DateOnly day, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), date = Day(day);
        return (await db.Database.SqlQuery<ActivityRow>($"SELECT UserId, VoiceSeconds, Messages FROM CoinPaid WHERE GuildId = {guild} AND Day = {date}")
                .ToListAsync(cancellationToken))
            .ToDictionary(row => Parse(row.UserId), row => new CoinActivity(Parse(row.UserId), row.VoiceSeconds, (int)row.Messages));
    }

    public async Task PayActivityAsync(ulong guildId, DateOnly day, CoinActivity paid, long coins, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), user = Id(paid.UserId), date = Day(day);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO CoinPaid (GuildId, UserId, Day, VoiceSeconds, Messages) VALUES ({guild}, {user}, {date}, {paid.VoiceSeconds}, {paid.Messages})
            ON CONFLICT (GuildId, UserId, Day) DO UPDATE SET VoiceSeconds = excluded.VoiceSeconds, Messages = excluded.Messages
            """, cancellationToken);
        if (coins != 0)
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO CoinLedger (GuildId, UserId, Amount, Kind, Note, ByUserId, AtUtc, DayKey)
                VALUES ({guild}, {user}, {coins}, 'activity', NULL, NULL, {at.ToUnixTimeSeconds()}, {date})
                ON CONFLICT (GuildId, UserId, Kind, DayKey) WHERE DayKey IS NOT NULL DO UPDATE SET Amount = Amount + excluded.Amount, AtUtc = excluded.AtUtc
                """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<ShopRole>> ShopAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<ShopRow>($"SELECT RoleId, PricePerHour FROM CoinShopRoles WHERE GuildId = {guild} ORDER BY PricePerHour")
                .ToListAsync(cancellationToken))
            .Select(row => new ShopRole(Parse(row.RoleId), (int)row.PricePerHour)).ToArray();
    }

    public async Task SetShopRoleAsync(ulong guildId, ulong roleId, int pricePerHour, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId), role = Id(roleId);
        if (pricePerHour <= 0)
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM CoinShopRoles WHERE GuildId = {guild} AND RoleId = {role}", cancellationToken);
        else
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO CoinShopRoles (GuildId, RoleId, PricePerHour) VALUES ({guild}, {role}, {pricePerHour})
                ON CONFLICT (GuildId, RoleId) DO UPDATE SET PricePerHour = excluded.PricePerHour
                """, cancellationToken);
    }

    public async Task<IReadOnlyList<RoleRental>> RentalsAsync(ulong? guildId, bool activeOnly, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string? guild = guildId is { } id ? Id(id) : null;
        return (await db.Database.SqlQuery<RentalRow>($"""
                SELECT * FROM CoinRentals WHERE ({guild} IS NULL OR GuildId = {guild}) AND ({(activeOnly ? 1 : 0)} = 0 OR EndedUtc IS NULL)
                ORDER BY StartedUtc DESC LIMIT 500
                """).ToListAsync(cancellationToken))
            .Select(row => new RoleRental(row.Id, Parse(row.GuildId), Parse(row.UserId), Parse(row.RoleId), (int)row.PricePerHour,
                DateTimeOffset.FromUnixTimeSeconds(row.StartedUtc), DateTimeOffset.FromUnixTimeSeconds(row.PaidUntilUtc),
                row.EndedUtc is { } ended ? DateTimeOffset.FromUnixTimeSeconds(ended) : null)).ToArray();
    }

    public async Task<long> StartRentalAsync(RoleRental rental, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<long>($"""
                INSERT INTO CoinRentals (GuildId, UserId, RoleId, PricePerHour, StartedUtc, PaidUntilUtc)
                VALUES ({Id(rental.GuildId)}, {Id(rental.UserId)}, {Id(rental.RoleId)}, {rental.PricePerHour}, {rental.Started.ToUnixTimeSeconds()}, {rental.PaidUntil.ToUnixTimeSeconds()})
                RETURNING Id AS Value
                """).ToListAsync(cancellationToken)).Single();
    }

    public async Task SetPaidUntilAsync(long rentalId, DateTimeOffset paidUntil, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE CoinRentals SET PaidUntilUtc = {paidUntil.ToUnixTimeSeconds()} WHERE Id = {rentalId}", cancellationToken);
    }

    public async Task EndRentalAsync(long rentalId, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE CoinRentals SET EndedUtc = {at.ToUnixTimeSeconds()} WHERE Id = {rentalId} AND EndedUtc IS NULL",
            cancellationToken);
    }

    public async Task<long> PlaceBetAsync(CoinBet bet, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        long? begin = bet.BeginAt?.ToUnixTimeSeconds(), pays = bet.Pays is { } coefficient ? (long)(coefficient * 100) : null;
        return (await db.Database.SqlQuery<long>($"""
                INSERT INTO CoinBets (GuildId, UserId, Game, MatchId, TeamId, TeamName, Amount, AtUtc, MatchName, BeginUtc, PaysHundredths)
                VALUES ({Id(bet.GuildId)}, {Id(bet.UserId)}, {bet.Game}, {bet.MatchId}, {bet.TeamId}, {bet.TeamName}, {bet.Amount}, {bet.At.ToUnixTimeSeconds()},
                        {bet.MatchName}, {begin}, {pays})
                RETURNING Id AS Value
                """).ToListAsync(cancellationToken)).Single();
    }

    public async Task<IReadOnlyList<CoinBet>> BetsAsync(ulong? guildId, bool openOnly, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string? guild = guildId is { } id ? Id(id) : null;
        return (await db.Database.SqlQuery<BetRow>($"""
                SELECT * FROM CoinBets WHERE ({guild} IS NULL OR GuildId = {guild}) AND ({(openOnly ? 1 : 0)} = 0 OR SettledUtc IS NULL)
                ORDER BY AtUtc DESC LIMIT 1000
                """).ToListAsync(cancellationToken))
            .Select(Bet).ToArray();
    }

    private static CoinBet Bet(BetRow row) => new(row.Id, Parse(row.GuildId), Parse(row.UserId), (int)row.Game, row.MatchId, row.TeamId, row.TeamName,
        row.Amount, DateTimeOffset.FromUnixTimeSeconds(row.AtUtc), row.MatchName, row.BeginUtc is { } begin ? DateTimeOffset.FromUnixTimeSeconds(begin) : null,
        row.Payout, row.SettledUtc is { } settled ? DateTimeOffset.FromUnixTimeSeconds(settled) : null, row.PaysHundredths / 100m);

    public async Task<IReadOnlyDictionary<ulong, int>> BetsWonAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<WonRow>($"SELECT UserId, COUNT(*) AS Won FROM CoinBets WHERE GuildId = {Id(guildId)} AND Payout > Amount GROUP BY UserId")
            .ToListAsync(cancellationToken)).ToDictionary(row => Parse(row.UserId), row => (int)row.Won);
    }

    public async Task<CoinEntry?> EntryAsync(ulong guildId, long entryId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<EntryRow>($"""
                SELECT Id, UserId, Amount, Kind, Note, ByUserId, AtUtc FROM CoinLedger WHERE GuildId = {Id(guildId)} AND Id = {entryId}
                """).ToListAsync(cancellationToken))
            .Select(row => new CoinEntry(row.Id, Parse(row.UserId), row.Amount, row.Kind, row.Note, row.ByUserId is { } by ? Parse(by) : null,
                DateTimeOffset.FromUnixTimeSeconds(row.AtUtc))).SingleOrDefault();
    }

    public async Task<long?> AddAppealAsync(CoinAppeal appeal, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<long>($"""
                INSERT INTO CoinAppeals (GuildId, EntryId, UserId, ByUserId, Amount, Reason, PollId, CreatedUtc)
                VALUES ({Id(appeal.GuildId)}, {appeal.EntryId}, {Id(appeal.UserId)}, {Id(appeal.By)}, {appeal.Amount}, {appeal.Reason},
                        {appeal.PollId.ToString()}, {appeal.At.ToUnixTimeSeconds()})
                ON CONFLICT (EntryId) DO NOTHING
                RETURNING Id AS Value
                """).ToListAsync(cancellationToken)).Cast<long?>().SingleOrDefault();
    }

    public async Task<IReadOnlyList<CoinAppeal>> AppealsAsync(ulong? guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string? guild = guildId is { } id ? Id(id) : null;
        return (await db.Database.SqlQuery<AppealRow>($"""
                SELECT * FROM CoinAppeals WHERE ({guild} IS NULL AND ResolvedUtc IS NULL) OR GuildId = {guild}
                ORDER BY CreatedUtc DESC, Id DESC LIMIT 200
                """).ToListAsync(cancellationToken))
            .Select(row => new CoinAppeal(row.Id, Parse(row.GuildId), row.EntryId, Parse(row.UserId), Parse(row.ByUserId), row.Amount, row.Reason,
                Guid.Parse(row.PollId), DateTimeOffset.FromUnixTimeSeconds(row.CreatedUtc),
                row.ResolvedUtc is { } resolved ? DateTimeOffset.FromUnixTimeSeconds(resolved) : null,
                Enum.TryParse<AppealOutcome>(row.Outcome, out var outcome) ? outcome : null)).ToArray();
    }

    public async Task ResolveAppealAsync(long appealId, AppealOutcome outcome, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE CoinAppeals SET ResolvedUtc = {at.ToUnixTimeSeconds()}, Outcome = {outcome.ToString()} WHERE Id = {appealId}", cancellationToken);
    }

    public async Task<IReadOnlyList<CoinBet>> BetsOnAsync(ulong guildId, int game, long matchId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = Id(guildId);
        return (await db.Database.SqlQuery<BetRow>($"""
                SELECT * FROM CoinBets WHERE GuildId = {guild} AND Game = {game} AND MatchId = {matchId} ORDER BY Amount DESC, AtUtc
                """).ToListAsync(cancellationToken))
            .Select(Bet).ToArray();
    }

    public async Task SettleBetAsync(long betId, long payout, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE CoinBets SET Payout = {payout}, SettledUtc = {at.ToUnixTimeSeconds()} WHERE Id = {betId} AND SettledUtc IS NULL", cancellationToken);
    }

    public async Task SetBetBeginAsync(int game, long matchId, DateTimeOffset begin, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE CoinBets SET BeginUtc = {begin.ToUnixTimeSeconds()} WHERE Game = {game} AND MatchId = {matchId} AND SettledUtc IS NULL", cancellationToken);
    }

    public async Task<bool> SetBetPaysAsync(long betId, decimal pays, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE CoinBets SET PaysHundredths = {(long)(pays * 100)} WHERE Id = {betId} AND PaysHundredths IS NULL AND SettledUtc IS NULL", cancellationToken) > 0;
    }

    private static async Task<long> BalanceAsync(HappyMixDbContext db, string guild, string user, CancellationToken cancellationToken) =>
        (await db.Database.SqlQuery<long>($"SELECT COALESCE(SUM(Amount), 0) AS Value FROM CoinLedger WHERE GuildId = {guild} AND UserId = {user}")
            .ToListAsync(cancellationToken)).Single();

    private static CoinSettings Settings(SettingsRow row) => new(Parse(row.GuildId), row.Enabled != 0, (int)row.VoicePerHour, (int)row.PerMessage,
        (int)row.MessagesPerDay, Parse(row.PenaltyChannelId), (int)row.AppealDays, (int)row.AppealVoteHours, row.Odds, (int)row.MaxBookmakerBet,
        (int)row.WeeklyTitle);

    private static string Id(ulong id) => id.ToString(CultureInfo.InvariantCulture);

    private static ulong Parse(string id) => ulong.Parse(id, CultureInfo.InvariantCulture);

    private static string Day(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private sealed record SettingsRow(string GuildId, long Enabled, long VoicePerHour, long PerMessage, long MessagesPerDay, string PenaltyChannelId,
        long AppealDays, long AppealVoteHours, string Odds, long MaxBookmakerBet, long WeeklyTitle);

    private sealed record WonRow(string UserId, long Won);

    private sealed record TotalRow(string UserId, long Balance, long Earned);

    private sealed record AppealRow(long Id, string GuildId, long EntryId, string UserId, string ByUserId, long Amount, string Reason, string PollId,
        long CreatedUtc, long? ResolvedUtc, string? Outcome);

    private sealed record EntryRow(long Id, string UserId, long Amount, string Kind, string? Note, string? ByUserId, long AtUtc);

    private sealed record ActivityRow(string UserId, long VoiceSeconds, long Messages);

    private sealed record ShopRow(string RoleId, long PricePerHour);

    private sealed record RentalRow(long Id, string GuildId, string UserId, string RoleId, long PricePerHour, long StartedUtc, long PaidUntilUtc, long? EndedUtc);

    private sealed record BetRow(long Id, string GuildId, string UserId, long Game, long MatchId, long TeamId, string TeamName, long Amount, long AtUtc,
        string MatchName, long? BeginUtc, long? Payout, long? SettledUtc, long? PaysHundredths);
}
