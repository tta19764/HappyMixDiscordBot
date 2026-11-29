using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// When a stats card was last read successfully, kept apart from the last try, so a failed or timed-out lookup no
/// longer makes old numbers look fresh. Existing working cards start from their fetch time.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261209000100_AddStatsSucceeded")]
internal sealed class AddStatsSucceeded : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE GameStatsCache ADD COLUMN SucceededUtc INTEGER NULL;
        UPDATE GameStatsCache SET SucceededUtc = FetchedUtc WHERE Status = 'Ok';
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE GameStatsCache DROP COLUMN SucceededUtc;");
}
