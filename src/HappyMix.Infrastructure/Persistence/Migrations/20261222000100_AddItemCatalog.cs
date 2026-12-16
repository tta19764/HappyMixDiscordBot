using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// The item catalog for the game item search: Steam's tags of each kind of item (hero, rarity, exterior…), what Steam
/// calls those tags and the items in Ukrainian and Russian, and when each account was last read for those names. Every
/// inventory is made due again, so the tags fill in with the next reads.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261222000100_AddItemCatalog")]
internal sealed class AddItemCatalog : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ItemTags (
            AppId INTEGER NOT NULL, MarketHashName TEXT NOT NULL, Category TEXT NOT NULL, Value TEXT NOT NULL,
            PRIMARY KEY (AppId, MarketHashName, Category, Value));
        CREATE TABLE ItemTagNames (
            AppId INTEGER NOT NULL, Category TEXT NOT NULL, Value TEXT NOT NULL, Language TEXT NOT NULL, Name TEXT NOT NULL, Color TEXT NULL,
            PRIMARY KEY (AppId, Category, Value, Language));
        CREATE TABLE ItemNames (
            AppId INTEGER NOT NULL, MarketHashName TEXT NOT NULL, Language TEXT NOT NULL, Name TEXT NOT NULL,
            PRIMARY KEY (AppId, MarketHashName, Language));
        CREATE TABLE InventoryLanguageScans (
            SteamId TEXT NOT NULL, AppId INTEGER NOT NULL, Language TEXT NOT NULL, CheckedUtc INTEGER NOT NULL,
            PRIMARY KEY (SteamId, AppId, Language));
        UPDATE InventoryScans SET CheckedUtc = 0;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE InventoryLanguageScans; DROP TABLE ItemNames; DROP TABLE ItemTagNames; DROP TABLE ItemTags;
        """);
}
