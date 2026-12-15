using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// ARAM checks of the other players (teammates and opponents) of shared League of Legends matches, made by the Find
/// ARAM players button: how many of their latest 10 matches were ARAM, and when that was asked.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219002000_AddLolAramChecks")]
internal sealed class AddLolAramChecks : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE LolAramChecks (
            Puuid TEXT NOT NULL PRIMARY KEY,
            AramGames INTEGER NOT NULL,
            CheckedUtc INTEGER NOT NULL
        );
        CREATE INDEX IX_LolAramChecks_CheckedUtc ON LolAramChecks (CheckedUtc);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE LolAramChecks;");
}
