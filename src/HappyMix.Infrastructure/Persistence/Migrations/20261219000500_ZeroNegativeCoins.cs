using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Penalties used to be able to take a balance below zero. Each member left below zero gets one "adjust" entry that brings
/// them back to 0, so the history still shows what happened.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000500_ZeroNegativeCoins")]
internal sealed class ZeroNegativeCoins : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        INSERT INTO CoinLedger (GuildId, UserId, Amount, Kind, Note, ByUserId, AtUtc)
        SELECT GuildId, UserId, -SUM(Amount), 'adjust', NULL, NULL, CAST(strftime('%s', 'now') AS INTEGER)
        FROM CoinLedger
        GROUP BY GuildId, UserId
        HAVING SUM(Amount) < 0;
        """);

    // The adjustments stay: putting debts back would be worse than keeping the 0.
    protected override void Down(MigrationBuilder migrationBuilder)
    {
    }
}
