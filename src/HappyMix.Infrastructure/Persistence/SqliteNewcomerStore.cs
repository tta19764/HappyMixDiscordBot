using System.Globalization;
using HappyMix.Application.Abstractions.Activity;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>The join queue and temporary members (Newcomers), one row per server and member.</summary>
internal sealed class SqliteNewcomerStore(IDbContextFactory<HappyMixDbContext> factory) : INewcomerStore
{
    private const int Pending = (int)NewcomerStatus.Pending, Regular = (int)NewcomerStatus.Regular,
        Temporary = (int)NewcomerStatus.Temporary, Left = (int)NewcomerStatus.Left;

    public async Task JoinedAsync(ulong guildId, ulong userId, string name, string? username, string? avatarUrl, DateTimeOffset joinedAt,
        CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO Newcomers (GuildId, UserId, Name, Username, AvatarUrl, JoinedUtc, Status)
            VALUES ({Id(guildId)}, {Id(userId)}, {name}, {username}, {avatarUrl}, {joinedAt.ToUnixTimeSeconds()}, {Pending})
            ON CONFLICT (GuildId, UserId) DO UPDATE SET
                WasTemporary = CASE WHEN Status = {Temporary} THEN 1 ELSE WasTemporary END,
                Name = excluded.Name, Username = excluded.Username, AvatarUrl = excluded.AvatarUrl, JoinedUtc = excluded.JoinedUtc,
                Status = {Pending}, DecidedBy = NULL, DecidedUtc = NULL, RemovedUtc = NULL, LeftThemself = 0, Error = NULL, WaitForVoice = 0
            """, cancellationToken);
    }

    public async Task LeftAsync(ulong guildId, ulong userId, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE Newcomers SET
                LeftThemself = CASE WHEN Status = {Temporary} THEN 1 ELSE LeftThemself END,
                RemovedUtc = CASE WHEN Status = {Temporary} THEN {at.ToUnixTimeSeconds()} ELSE RemovedUtc END,
                Status = CASE WHEN Status = {Pending} THEN {Left} ELSE Status END
            WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND RemovedUtc IS NULL AND Status IN ({Pending}, {Temporary})
            """, cancellationToken);
    }

    public async Task<bool> DecideAsync(ulong guildId, ulong userId, NewcomerStatus status, ulong adminId, DateTimeOffset at,
        CancellationToken cancellationToken = default)
    {
        if (status is not (NewcomerStatus.Regular or NewcomerStatus.Temporary))
            throw new ArgumentOutOfRangeException(nameof(status));
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        // Pending members get either decision; a temporary member still in the server can still be kept.
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE Newcomers SET Status = {(int)status}, DecidedBy = {Id(adminId)}, DecidedUtc = {at.ToUnixTimeSeconds()}, Error = NULL
            WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND RemovedUtc IS NULL
              AND (Status = {Pending} OR (Status = {Temporary} AND {(int)status} = {Regular}))
            """, cancellationToken) > 0;
    }

    public async Task RemovedAsync(ulong guildId, ulong userId, DateTimeOffset at, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE Newcomers SET RemovedUtc = {at.ToUnixTimeSeconds()}, Error = NULL
            WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND Status = {Temporary} AND RemovedUtc IS NULL
            """, cancellationToken);
    }

    public async Task FailedAsync(ulong guildId, ulong userId, string reason, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE Newcomers SET Error = {reason}
            WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)} AND Status = {Temporary} AND RemovedUtc IS NULL
            """, cancellationToken);
    }

    public async Task<Newcomer?> GetAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<Row>($"SELECT * FROM Newcomers WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}")
            .ToListAsync(cancellationToken);
        return rows.Select(Map).FirstOrDefault();
    }

    public async Task<IReadOnlyList<Newcomer>> ListAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<Row>($"SELECT * FROM Newcomers WHERE GuildId = {Id(guildId)} ORDER BY JoinedUtc DESC")
            .ToListAsync(cancellationToken);
        return rows.Select(Map).ToArray();
    }

    public async Task<IReadOnlyList<Newcomer>> WaitingAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        var rows = await db.Database.SqlQuery<Row>($"SELECT * FROM Newcomers WHERE Status = {Temporary} AND RemovedUtc IS NULL")
            .ToListAsync(cancellationToken);
        return rows.Select(Map).ToArray();
    }

    public async Task<int> PendingCountAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (int)(await db.Database.SqlQuery<long>(
            $"SELECT COUNT(*) AS Value FROM Newcomers WHERE GuildId = {Id(guildId)} AND Status = {Pending}").ToListAsync(cancellationToken)).FirstOrDefault();
    }

    public async Task SetWaitForVoiceAsync(ulong guildId, ulong userId, bool wait, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE Newcomers SET WaitForVoice = {(wait ? 1 : 0)} WHERE GuildId = {Id(guildId)} AND UserId = {Id(userId)}", cancellationToken);
    }

    public async Task AddInviteAsync(TemporaryInvite invite, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO TemporaryInvites (GuildId, Code, ChannelId, CreatedBy, CreatedUtc, ExpiresUtc, MaxUses, Uses)
            VALUES ({Id(invite.GuildId)}, {invite.Code}, {Id(invite.ChannelId)}, {Id(invite.CreatedBy)}, {invite.CreatedAt.ToUnixTimeSeconds()},
                    {invite.ExpiresAt?.ToUnixTimeSeconds()}, {invite.MaxUses}, {invite.Uses})
            """, cancellationToken);
    }

    public async Task<IReadOnlyList<TemporaryInvite>> InvitesAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        return (await db.Database.SqlQuery<InviteRow>($"SELECT * FROM TemporaryInvites WHERE GuildId = {Id(guildId)} ORDER BY CreatedUtc DESC")
                .ToListAsync(cancellationToken))
            .Select(row => new TemporaryInvite(ulong.Parse(row.GuildId, CultureInfo.InvariantCulture), row.Code, ulong.Parse(row.ChannelId, CultureInfo.InvariantCulture),
                ulong.Parse(row.CreatedBy, CultureInfo.InvariantCulture), DateTimeOffset.FromUnixTimeSeconds(row.CreatedUtc),
                row.ExpiresUtc is { } expires ? DateTimeOffset.FromUnixTimeSeconds(expires) : null, (int)row.MaxUses, (int)row.Uses)).ToArray();
    }

    public async Task SetInviteUsesAsync(ulong guildId, string code, int uses, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE TemporaryInvites SET Uses = {uses} WHERE GuildId = {Id(guildId)} AND Code = {code}", cancellationToken);
    }

    public async Task RemoveInviteAsync(ulong guildId, string code, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM TemporaryInvites WHERE GuildId = {Id(guildId)} AND Code = {code}", cancellationToken);
    }

    private static Newcomer Map(Row row) => new(ulong.Parse(row.GuildId, CultureInfo.InvariantCulture), ulong.Parse(row.UserId, CultureInfo.InvariantCulture),
        row.Name, row.Username, row.AvatarUrl, DateTimeOffset.FromUnixTimeSeconds(row.JoinedUtc), (NewcomerStatus)row.Status, row.WasTemporary != 0,
        row.DecidedBy is { } by ? ulong.Parse(by, CultureInfo.InvariantCulture) : null,
        row.DecidedUtc is { } decided ? DateTimeOffset.FromUnixTimeSeconds(decided) : null,
        row.RemovedUtc is { } removed ? DateTimeOffset.FromUnixTimeSeconds(removed) : null, row.LeftThemself != 0, row.Error, row.WaitForVoice != 0);

    private static string Id(ulong value) => value.ToString(CultureInfo.InvariantCulture);

    private sealed record Row(string GuildId, string UserId, string Name, string? Username, string? AvatarUrl, long JoinedUtc, long Status,
        long WasTemporary, string? DecidedBy, long? DecidedUtc, long? RemovedUtc, long LeftThemself, string? Error, long WaitForVoice);

    private sealed record InviteRow(string GuildId, string Code, string ChannelId, string CreatedBy, long CreatedUtc, long? ExpiresUtc, long MaxUses, long Uses);
}
