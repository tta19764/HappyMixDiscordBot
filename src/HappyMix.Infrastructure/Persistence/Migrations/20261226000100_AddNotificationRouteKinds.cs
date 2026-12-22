using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Whether a group's channel also gets its votes and new episodes. Both were always posted before, so both start on.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261226000100_AddNotificationRouteKinds")]
internal sealed class AddNotificationRouteKinds : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE NotificationRoutes ADD COLUMN Votes INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE NotificationRoutes ADD COLUMN Episodes INTEGER NOT NULL DEFAULT 1;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE NotificationRoutes DROP COLUMN Episodes;
        ALTER TABLE NotificationRoutes DROP COLUMN Votes;
        """);
}
