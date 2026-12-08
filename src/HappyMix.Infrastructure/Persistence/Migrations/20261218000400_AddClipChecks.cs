using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Daily checks of Outplayed clips: when each was last checked (OutplayedClips.CheckedUtc), how many checks in a row
/// found it missing (Misses), and whether it is hidden for that (Gone).
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000400_AddClipChecks")]
internal sealed class AddClipChecks : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE OutplayedClips ADD COLUMN CheckedUtc INTEGER NULL;
        ALTER TABLE OutplayedClips ADD COLUMN Misses INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE OutplayedClips ADD COLUMN Gone INTEGER NOT NULL DEFAULT 0;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE OutplayedClips DROP COLUMN Gone;
        ALTER TABLE OutplayedClips DROP COLUMN Misses;
        ALTER TABLE OutplayedClips DROP COLUMN CheckedUtc;
        """);
}
