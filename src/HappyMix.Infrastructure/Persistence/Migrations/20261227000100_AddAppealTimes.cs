using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>How long a penalty can be appealed and how long administrators vote on it. Both were fixed before: 7 days and 24 hours.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261227000100_AddAppealTimes")]
internal sealed class AddAppealTimes : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE CoinSettings ADD COLUMN AppealDays INTEGER NOT NULL DEFAULT 7;
        ALTER TABLE CoinSettings ADD COLUMN AppealVoteHours INTEGER NOT NULL DEFAULT 24;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE CoinSettings DROP COLUMN AppealVoteHours;
        ALTER TABLE CoinSettings DROP COLUMN AppealDays;
        """);
}
