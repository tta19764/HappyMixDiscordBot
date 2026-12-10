using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Game time per member, UTC day and game (GameDaily) and the weekly leaderboard titles (MemberTitles).</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000700_AddLeaderboard")]
internal sealed class AddLeaderboard : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE GameDaily (
            UserId TEXT NOT NULL,
            Day TEXT NOT NULL,
            Game TEXT NOT NULL,
            Seconds INTEGER NOT NULL,
            PRIMARY KEY (UserId, Day, Game)
        );
        CREATE TABLE MemberTitles (
            GuildId TEXT NOT NULL,
            Kind TEXT NOT NULL,
            WeekStart TEXT NOT NULL,
            UserId TEXT NOT NULL,
            Value TEXT NOT NULL,
            AwardedUtc INTEGER NOT NULL,
            PRIMARY KEY (GuildId, Kind, WeekStart)
        );
        CREATE INDEX IX_MemberTitles_User ON MemberTitles (GuildId, UserId);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE MemberTitles;
        DROP TABLE GameDaily;
        """);
}
