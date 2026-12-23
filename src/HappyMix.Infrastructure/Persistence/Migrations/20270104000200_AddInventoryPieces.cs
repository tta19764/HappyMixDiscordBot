using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>The float, pattern, stickers and charms of single CS2 items. CS2 inventories become due for a read, so that they fill soon.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270104000200_AddInventoryPieces")]
internal sealed class AddInventoryPieces : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE InventoryPieces (
            SteamId TEXT NOT NULL, AppId INTEGER NOT NULL, AssetId TEXT NOT NULL, MarketHashName TEXT NOT NULL,
            Wear REAL NULL, Pattern INTEGER NULL, Extras TEXT NOT NULL,
            PRIMARY KEY (SteamId, AppId, AssetId)) WITHOUT ROWID;
        UPDATE InventoryScans SET CheckedUtc = CheckedUtc - 43200 WHERE AppId = 730;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE InventoryPieces;");
}
