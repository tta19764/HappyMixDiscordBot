using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// When each watchlist title tells its people about new episodes (WatchNotify; no row means on the day it comes out),
/// and which episodes were already announced (WatchSent).
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000300_AddWatchNotify")]
internal sealed class AddWatchNotify : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE WatchNotify (
            ItemId TEXT PRIMARY KEY NOT NULL,
            Off INTEGER NOT NULL DEFAULT 0,
            DelayDays INTEGER NOT NULL DEFAULT 0,
            AtMinute INTEGER NULL
        );
        CREATE TABLE WatchSent (
            ItemId TEXT NOT NULL,
            Season INTEGER NOT NULL,
            Episode INTEGER NOT NULL,
            SentUtc INTEGER NOT NULL,
            PRIMARY KEY (ItemId, Season, Episode)
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE WatchSent; DROP TABLE WatchNotify;");
}
