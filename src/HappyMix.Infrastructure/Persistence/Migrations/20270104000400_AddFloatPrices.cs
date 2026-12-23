using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>CSFloat's cheapest listing with a float as good as each item's, and what is needed to inspect an item in the game.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270104000400_AddFloatPrices")]
internal sealed class AddFloatPrices : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE FloatPrices (
            MarketHashName TEXT NOT NULL, Wear REAL NOT NULL, Cents INTEGER NULL, ListingId TEXT NULL, CheckedUtc INTEGER NOT NULL,
            PRIMARY KEY (MarketHashName, Wear)) WITHOUT ROWID;
        ALTER TABLE InventoryPieces ADD COLUMN Certificate TEXT NULL;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE InventoryPieces DROP COLUMN Certificate;
        DROP TABLE FloatPrices;
        """);
}
