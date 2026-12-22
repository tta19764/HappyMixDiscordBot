using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Numbers that were fixed before and a server can now choose. A server without a row has the old ones.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261228000100_AddServerRules")]
internal sealed class AddServerRules : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ServerRules (
            GuildId TEXT NOT NULL PRIMARY KEY,
            WeekMatches INTEGER NOT NULL DEFAULT 5,
            AllTimeMatches INTEGER NOT NULL DEFAULT 10,
            TopGames INTEGER NOT NULL DEFAULT 10,
            TitleHour INTEGER NOT NULL DEFAULT 23,
            BirthdayHour INTEGER NOT NULL DEFAULT 9,
            InviteDays INTEGER NOT NULL DEFAULT 3,
            MaxInvitees INTEGER NOT NULL DEFAULT 50,
            LinkedAccounts INTEGER NOT NULL DEFAULT 5,
            ClipRepostMinutes INTEGER NOT NULL DEFAULT 10,
            ClipMisses INTEGER NOT NULL DEFAULT 2
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE ServerRules;");
}
