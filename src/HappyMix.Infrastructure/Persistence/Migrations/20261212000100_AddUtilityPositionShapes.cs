using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Utility positions can be any shape: <c>Shape</c> holds the polygon's points as invariant text ("x,y x,y …"); X–H stay
/// as the box around it. Rectangles saved before keep working from X–H.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261212000100_AddUtilityPositionShapes")]
internal sealed class AddUtilityPositionShapes : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE UtilityPositions ADD COLUMN Shape TEXT NULL;");

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE UtilityPositions DROP COLUMN Shape;");
}
