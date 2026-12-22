using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Members' dashboard choices in a server, like the Home layout and pinned pages; user 0 is the server's default.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261224000100_AddDashboardPreferences")]
internal sealed class AddDashboardPreferences : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE DashboardPreferences (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, Key TEXT NOT NULL, Value TEXT NOT NULL, PRIMARY KEY (GuildId, UserId, Key));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE DashboardPreferences;");
}
