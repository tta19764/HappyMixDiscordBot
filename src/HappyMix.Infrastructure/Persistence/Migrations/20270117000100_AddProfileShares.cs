using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Links to members' profiles that open without signing in, and what each shows.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270117000100_AddProfileShares")]
internal sealed class AddProfileShares : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ProfileShares (
            Token TEXT NOT NULL PRIMARY KEY,
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            Parts TEXT NOT NULL,
            UNIQUE (GuildId, UserId)
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE ProfileShares;");
}
