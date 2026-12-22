using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Settings of the whole bot its owner changed on the dashboard, by configuration path.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261229000100_AddBotSettings")]
internal sealed class AddBotSettings : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE BotSettings (
            Path TEXT NOT NULL PRIMARY KEY COLLATE NOCASE,
            Value TEXT NOT NULL
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE BotSettings;");
}
