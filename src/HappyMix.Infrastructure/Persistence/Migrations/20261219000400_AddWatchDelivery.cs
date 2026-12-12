using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// How each person hears about new episodes (WatchDelivery): Mode for their groups' lists (no row: the group's channel),
/// PersonalMode for their own list (no row: the dashboard bell).
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000400_AddWatchDelivery")]
internal sealed class AddWatchDelivery : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE WatchDelivery (
            UserId TEXT PRIMARY KEY NOT NULL,
            Mode INTEGER NOT NULL DEFAULT 0,
            GuildId TEXT NULL,
            PersonalMode INTEGER NOT NULL DEFAULT 0
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE WatchDelivery;");
}
