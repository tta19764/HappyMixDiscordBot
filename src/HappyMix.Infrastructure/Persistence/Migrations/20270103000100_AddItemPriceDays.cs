using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>What an item cost at the end of each day it was asked for, to tell which ones became more or less expensive. Starts with the prices known now.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270103000100_AddItemPriceDays")]
internal sealed class AddItemPriceDays : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ItemPriceDays (
            AppId INTEGER NOT NULL, MarketHashName TEXT NOT NULL, Day TEXT NOT NULL, Cents INTEGER NOT NULL,
            PRIMARY KEY (AppId, MarketHashName, Day)) WITHOUT ROWID;
        INSERT INTO ItemPriceDays (AppId, MarketHashName, Day, Cents)
            SELECT AppId, MarketHashName, date(CheckedUtc, 'unixepoch'), Cents FROM MarketPrices WHERE Cents IS NOT NULL;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE ItemPriceDays;");
}
