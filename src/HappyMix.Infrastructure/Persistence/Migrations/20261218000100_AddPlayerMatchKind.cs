using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>The kind of a saved Dota 2 match (PlayerMatches.Kind: ranked, normal, turbo or other); earlier rows get it on the next read.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000100_AddPlayerMatchKind")]
internal sealed class AddPlayerMatchKind : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("ALTER TABLE PlayerMatches ADD COLUMN Kind TEXT NULL;");

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("ALTER TABLE PlayerMatches DROP COLUMN Kind;");
}
