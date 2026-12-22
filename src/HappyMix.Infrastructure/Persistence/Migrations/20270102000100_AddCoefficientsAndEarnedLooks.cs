using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Bets at a bookmaker's coefficient, kept in hundredths with the bet, and what a member must reach to earn a look.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270102000100_AddCoefficientsAndEarnedLooks")]
internal sealed class AddCoefficientsAndEarnedLooks : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE CoinSettings ADD COLUMN Odds TEXT NOT NULL DEFAULT 'players';
        ALTER TABLE CoinSettings ADD COLUMN MaxBookmakerBet INTEGER NOT NULL DEFAULT 500;
        ALTER TABLE CoinBets ADD COLUMN PaysHundredths INTEGER NULL;
        ALTER TABLE LookPrices ADD COLUMN Goal INTEGER NULL;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE LookPrices DROP COLUMN Goal;
        ALTER TABLE CoinBets DROP COLUMN PaysHundredths;
        ALTER TABLE CoinSettings DROP COLUMN MaxBookmakerBet;
        ALTER TABLE CoinSettings DROP COLUMN Odds;
        """);
}
