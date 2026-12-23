using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>The token of a Steam account's trade link; it goes away with the account.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270104000500_AddTradeTokens")]
internal sealed class AddTradeTokens : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE SteamAccounts ADD COLUMN TradeToken TEXT NULL;");

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE SteamAccounts DROP COLUMN TradeToken;");
}
