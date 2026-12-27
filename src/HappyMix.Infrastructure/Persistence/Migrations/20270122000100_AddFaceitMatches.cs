using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// FACEIT matches of people who share their stats, kept for the seasons, and how far each account's were read. Deleted
/// with the person's other stats. Plain tables used through SQL.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270122000100_AddFaceitMatches")]
internal sealed class AddFaceitMatches : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE FaceitMatches (UserId TEXT NOT NULL, SteamId TEXT NOT NULL, MatchId TEXT NOT NULL, Round INTEGER NOT NULL, FinishedUtc INTEGER NOT NULL,
            Won INTEGER NOT NULL, Map TEXT NULL, Kills INTEGER NOT NULL, Deaths INTEGER NOT NULL, Assists INTEGER NOT NULL, KillDeath REAL NULL, Adr REAL NULL,
            Headshots REAL NULL, Rounds INTEGER NULL, OurScore INTEGER NULL, TheirScore INTEGER NULL, PRIMARY KEY (UserId, SteamId, MatchId, Round));
        CREATE INDEX IX_FaceitMatches_Finished ON FaceitMatches (UserId, FinishedUtc);
        CREATE TABLE FaceitReadings (UserId TEXT NOT NULL, SteamId TEXT NOT NULL, FaceitId TEXT NOT NULL, CheckedUtc INTEGER NOT NULL, Total INTEGER NOT NULL,
            NewestUtc INTEGER NULL, OldestUtc INTEGER NULL, Whole INTEGER NOT NULL, PRIMARY KEY (UserId, SteamId));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE FaceitReadings; DROP TABLE FaceitMatches;");
}
