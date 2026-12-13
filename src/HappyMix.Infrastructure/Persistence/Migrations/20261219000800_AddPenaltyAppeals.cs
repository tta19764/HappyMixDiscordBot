using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Penalty appeals: one per penalty entry, decided by an administrators' vote (the poll).</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000800_AddPenaltyAppeals")]
internal sealed class AddPenaltyAppeals : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE CoinAppeals (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            GuildId TEXT NOT NULL,
            EntryId INTEGER NOT NULL UNIQUE,
            UserId TEXT NOT NULL,
            ByUserId TEXT NOT NULL,
            Amount INTEGER NOT NULL,
            Reason TEXT NOT NULL,
            PollId TEXT NOT NULL,
            CreatedUtc INTEGER NOT NULL,
            ResolvedUtc INTEGER NULL,
            Outcome TEXT NULL
        );
        CREATE INDEX IX_CoinAppeals_Open ON CoinAppeals (ResolvedUtc);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE CoinAppeals;");
}
