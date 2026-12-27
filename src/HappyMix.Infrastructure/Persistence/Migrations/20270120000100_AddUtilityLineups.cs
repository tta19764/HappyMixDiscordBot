using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// One video can show several lineups, so they get a table of their own. The lineup a video had moves there with the
/// video's id; a video without one still waits to be sorted.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270120000100_AddUtilityLineups")]
internal sealed class AddUtilityLineups : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE UtilityLineups (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, ClipId TEXT NOT NULL, Map TEXT NOT NULL, Side TEXT NOT NULL, Kind TEXT NOT NULL,
            Landing TEXT NOT NULL, ThrowFrom TEXT NULL, AddedBy TEXT NOT NULL);
        CREATE INDEX IX_UtilityLineups_Clip ON UtilityLineups (ClipId);
        INSERT INTO UtilityLineups (Id, GuildId, ClipId, Map, Side, Kind, Landing, ThrowFrom, AddedBy)
            SELECT Id, GuildId, Id, Map, Side, Kind, Landing, ThrowFrom, AddedBy FROM UtilityClips
            WHERE Side IS NOT NULL AND Kind IS NOT NULL AND Landing IS NOT NULL ORDER BY AddedUtc;
        ALTER TABLE UtilityClips DROP COLUMN Side;
        ALTER TABLE UtilityClips DROP COLUMN Kind;
        ALTER TABLE UtilityClips DROP COLUMN Landing;
        ALTER TABLE UtilityClips DROP COLUMN ThrowFrom;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE UtilityClips ADD COLUMN Side TEXT NULL;
        ALTER TABLE UtilityClips ADD COLUMN Kind TEXT NULL;
        ALTER TABLE UtilityClips ADD COLUMN Landing TEXT NULL;
        ALTER TABLE UtilityClips ADD COLUMN ThrowFrom TEXT NULL;
        UPDATE UtilityClips SET (Map, Side, Kind, Landing, ThrowFrom) =
            (SELECT Map, Side, Kind, Landing, ThrowFrom FROM UtilityLineups WHERE ClipId = UtilityClips.Id ORDER BY rowid LIMIT 1)
            WHERE EXISTS (SELECT 1 FROM UtilityLineups WHERE ClipId = UtilityClips.Id);
        DROP TABLE UtilityLineups;
        """);
}
