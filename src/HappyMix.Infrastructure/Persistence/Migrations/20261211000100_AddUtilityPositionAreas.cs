using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Utility positions get Ukrainian and Russian names, an area on the map picture (parts of its width and height) and a
/// Hidden flag for built-in callouts a server removed; servers can upload one picture per map.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261211000100_AddUtilityPositionAreas")]
internal sealed class AddUtilityPositionAreas : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE UtilityPositions ADD COLUMN NameUk TEXT NULL;
        ALTER TABLE UtilityPositions ADD COLUMN NameRu TEXT NULL;
        ALTER TABLE UtilityPositions ADD COLUMN X REAL NULL;
        ALTER TABLE UtilityPositions ADD COLUMN Y REAL NULL;
        ALTER TABLE UtilityPositions ADD COLUMN W REAL NULL;
        ALTER TABLE UtilityPositions ADD COLUMN H REAL NULL;
        ALTER TABLE UtilityPositions ADD COLUMN Hidden INTEGER NOT NULL DEFAULT 0;
        CREATE TABLE UtilityMapImages (
            GuildId TEXT NOT NULL, Map TEXT NOT NULL, ContentType TEXT NOT NULL, Data BLOB NOT NULL, UpdatedUtc INTEGER NOT NULL,
            PRIMARY KEY (GuildId, Map));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE UtilityMapImages;
        ALTER TABLE UtilityPositions DROP COLUMN Hidden;
        ALTER TABLE UtilityPositions DROP COLUMN H;
        ALTER TABLE UtilityPositions DROP COLUMN W;
        ALTER TABLE UtilityPositions DROP COLUMN Y;
        ALTER TABLE UtilityPositions DROP COLUMN X;
        ALTER TABLE UtilityPositions DROP COLUMN NameRu;
        ALTER TABLE UtilityPositions DROP COLUMN NameUk;
        """);
}
