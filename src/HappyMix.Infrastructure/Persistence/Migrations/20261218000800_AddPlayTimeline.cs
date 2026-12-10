using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Play settings per member (no row: everything on), the merged game each member plays now, and which sources saw each
/// day's game time (1 Steam, 2 Discord).
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000800_AddPlayTimeline")]
internal sealed class AddPlayTimeline : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE PlaySettings (
            UserId TEXT NOT NULL PRIMARY KEY,
            Share INTEGER NOT NULL DEFAULT 1,
            UseSteam INTEGER NOT NULL DEFAULT 1,
            UseDiscord INTEGER NOT NULL DEFAULT 1,
            Hidden TEXT NOT NULL DEFAULT '[]'
        );
        CREATE TABLE PlayingNow (
            UserId TEXT NOT NULL PRIMARY KEY,
            Game TEXT NOT NULL,
            Sources INTEGER NOT NULL,
            StartedUtc INTEGER NOT NULL,
            SeenUtc INTEGER NOT NULL
        );
        ALTER TABLE GameDaily ADD COLUMN Sources INTEGER NOT NULL DEFAULT 0;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE PlayingNow;
        DROP TABLE PlaySettings;
        """);
}
