using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>The second of its video a lineup begins at.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270121000100_AddLineupStarts")]
internal sealed class AddLineupStarts : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE UtilityLineups ADD COLUMN StartsAt INTEGER NULL;");

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE UtilityLineups DROP COLUMN StartsAt;");
}
