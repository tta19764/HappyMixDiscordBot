using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Maps come with the program now, so the pictures servers uploaded go, and with them the shapes drawn on those
/// pictures: they don't fit the new ones. The names stay.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270116000100_RemoveUtilityMapImages")]
internal sealed class RemoveUtilityMapImages : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        UPDATE UtilityPositions SET X = NULL, Y = NULL, W = NULL, H = NULL, Shape = NULL;
        DROP TABLE UtilityMapImages;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE UtilityMapImages (
            GuildId TEXT NOT NULL, Map TEXT NOT NULL, ContentType TEXT NOT NULL, Data BLOB NOT NULL, UpdatedUtc INTEGER NOT NULL,
            PRIMARY KEY (GuildId, Map));
        """);
}
