using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Members may bet on a series as often as they like, on either team: the one-bet-a-series index goes.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000600_ManyBetsPerSeries")]
internal sealed class ManyBetsPerSeries : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP INDEX IF EXISTS IX_CoinBets_One;
        CREATE INDEX IX_CoinBets_Series ON CoinBets (GuildId, Game, MatchId);
        """);

    // Not unique again: a member may already have several bets on one series.
    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP INDEX IF EXISTS IX_CoinBets_Series;
        CREATE INDEX IX_CoinBets_One ON CoinBets (GuildId, UserId, Game, MatchId);
        """);
}
