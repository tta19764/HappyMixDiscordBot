using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>The server's regulars (marked by an administrator) and how the server treats them.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000900_AddMembership")]
internal sealed class AddMembership : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE Regulars (
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            MarkedBy TEXT NOT NULL,
            MarkedUtc INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId)
        );
        CREATE TABLE MembershipSettings (
            GuildId TEXT NOT NULL PRIMARY KEY,
            LeaderboardRegularsOnly INTEGER NOT NULL DEFAULT 0,
            RegularsFirst INTEGER NOT NULL DEFAULT 0
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE MembershipSettings;
        DROP TABLE Regulars;
        """);
}
