using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Coin votes: a vote whose voters may pay coins for extra weight; PollBoosts keeps what each voter bought.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000700_AddCoinVotes")]
internal sealed class AddCoinVotes : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE Polls ADD COLUMN CoinVotes INTEGER NOT NULL DEFAULT 0;
        CREATE TABLE PollBoosts (
            PollId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            Extra INTEGER NOT NULL,
            Paid INTEGER NOT NULL,
            PRIMARY KEY (PollId, UserId)
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE PollBoosts;
        ALTER TABLE Polls DROP COLUMN CoinVotes;
        """);
}
