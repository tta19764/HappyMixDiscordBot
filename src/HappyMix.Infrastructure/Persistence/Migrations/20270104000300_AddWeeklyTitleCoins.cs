using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>How many coins a weekly title pays on a server.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270104000300_AddWeeklyTitleCoins")]
internal sealed class AddWeeklyTitleCoins : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("ALTER TABLE CoinSettings ADD COLUMN WeeklyTitle INTEGER NOT NULL DEFAULT 100;");

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE CoinSettings DROP COLUMN WeeklyTitle;");
}
