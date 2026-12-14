using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Riot accounts linked on My games, for League of Legends stats. A person can link several; each Riot account (by its
/// puuid) belongs to one Discord account. Their cards go in GameStatsCache like the Steam ones, keyed by puuid.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219001000_AddRiotAccounts")]
internal sealed class AddRiotAccounts : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE RiotAccounts (
            UserId TEXT NOT NULL,
            Puuid TEXT NOT NULL,
            GameName TEXT NOT NULL,
            TagLine TEXT NOT NULL,
            Region TEXT NOT NULL,
            LinkedUtc INTEGER NOT NULL,
            IsMain INTEGER NOT NULL DEFAULT 0,
            ShowStats INTEGER NOT NULL DEFAULT 1,
            Label TEXT NULL,
            PRIMARY KEY (UserId, Puuid)
        );
        CREATE UNIQUE INDEX IX_RiotAccounts_Puuid ON RiotAccounts (Puuid);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE RiotAccounts;");
}
