using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Steam inventory value: the last read of each Steam account's CS2 and Dota 2 inventory and its items, Steam Market
/// prices in US dollars, each member's value per UTC day, each member's sharing and currency choice, daily exchange rates
/// (in millionths), pictures of items looked up for price alerts, and the alerts (targets in their own currency).
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261220000100_AddSteamInventory")]
internal sealed class AddSteamInventory : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE InventoryScans (
            SteamId TEXT NOT NULL, AppId INTEGER NOT NULL, Status INTEGER NOT NULL, CheckedUtc INTEGER NOT NULL, ItemCount INTEGER NOT NULL,
            PRIMARY KEY (SteamId, AppId));
        CREATE TABLE InventoryItems (
            SteamId TEXT NOT NULL, AppId INTEGER NOT NULL, MarketHashName TEXT NOT NULL, Name TEXT NOT NULL, Icon TEXT NULL,
            Count INTEGER NOT NULL, Marketable INTEGER NOT NULL, PRIMARY KEY (SteamId, AppId, MarketHashName));
        CREATE TABLE MarketPrices (
            AppId INTEGER NOT NULL, MarketHashName TEXT NOT NULL, Cents INTEGER NULL, CheckedUtc INTEGER NOT NULL,
            PRIMARY KEY (AppId, MarketHashName));
        CREATE TABLE InventorySnapshots (
            UserId TEXT NOT NULL, Day TEXT NOT NULL, Cs2Cents INTEGER NOT NULL, Dota2Cents INTEGER NOT NULL, PRIMARY KEY (UserId, Day));
        CREATE TABLE InventoryUsers (UserId TEXT NOT NULL PRIMARY KEY, Shared INTEGER NOT NULL DEFAULT 0, Currency INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE ExchangeRates (Id INTEGER NOT NULL PRIMARY KEY, EurMicros INTEGER NOT NULL, UahMicros INTEGER NOT NULL, CheckedUtc INTEGER NOT NULL);
        CREATE TABLE ItemIcons (AppId INTEGER NOT NULL, MarketHashName TEXT NOT NULL, Icon TEXT NOT NULL, PRIMARY KEY (AppId, MarketHashName));
        CREATE TABLE PriceWatches (
            Id TEXT NOT NULL PRIMARY KEY, UserId TEXT NOT NULL, GuildId TEXT NOT NULL, AppId INTEGER NOT NULL, MarketHashName TEXT NOT NULL,
            TargetCents INTEGER NOT NULL, Currency INTEGER NOT NULL DEFAULT 0, CreatedUtc INTEGER NOT NULL, NotifiedUtc INTEGER NULL);
        CREATE INDEX IX_PriceWatches_User ON PriceWatches (UserId);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE PriceWatches; DROP TABLE ItemIcons; DROP TABLE ExchangeRates; DROP TABLE InventoryUsers; DROP TABLE InventorySnapshots; DROP TABLE MarketPrices;
        DROP TABLE InventoryItems; DROP TABLE InventoryScans;
        """);
}
