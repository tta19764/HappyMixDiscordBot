using System.Globalization;
using HappyMix.Application.Abstractions.Guilds;
using Microsoft.EntityFrameworkCore;

namespace HappyMix.Infrastructure.Persistence;

/// <summary>ServerRules: one row for a server that changed something.</summary>
internal sealed class SqliteServerRulesStore(IDbContextFactory<HappyMixDbContext> factory) : IServerRulesStore
{
    public async Task<ServerRules> GetAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        string guild = guildId.ToString(CultureInfo.InvariantCulture);
        var row = (await db.Database.SqlQuery<Row>($"""
            SELECT WeekMatches, AllTimeMatches, TopGames, TitleHour, BirthdayHour, InviteDays, MaxInvitees, LinkedAccounts, ClipRepostMinutes, ClipMisses
            FROM ServerRules WHERE GuildId = {guild}
            """).ToListAsync(cancellationToken)).FirstOrDefault();
        return row is null ? new ServerRules(guildId) : new ServerRules(guildId, row.WeekMatches, row.AllTimeMatches, row.TopGames, row.TitleHour, row.BirthdayHour,
            row.InviteDays, row.MaxInvitees, row.LinkedAccounts, row.ClipRepostMinutes, row.ClipMisses);
    }

    public async Task SaveAsync(ServerRules rules, CancellationToken cancellationToken = default)
    {
        await using var db = await factory.CreateDbContextAsync(cancellationToken);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT OR REPLACE INTO ServerRules (GuildId, WeekMatches, AllTimeMatches, TopGames, TitleHour, BirthdayHour, InviteDays, MaxInvitees, LinkedAccounts,
                ClipRepostMinutes, ClipMisses)
            VALUES ({rules.GuildId.ToString(CultureInfo.InvariantCulture)}, {rules.WeekMatches}, {rules.AllTimeMatches}, {rules.TopGames}, {rules.TitleHour},
                {rules.BirthdayHour}, {rules.InviteDays}, {rules.MaxInvitees}, {rules.LinkedAccounts}, {rules.ClipRepostMinutes}, {rules.ClipMisses})
            """, cancellationToken);
    }

    private sealed record Row(int WeekMatches, int AllTimeMatches, int TopGames, int TitleHour, int BirthdayHour, int InviteDays, int MaxInvitees, int LinkedAccounts,
        int ClipRepostMinutes, int ClipMisses);
}
