using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Pictures members put on top of their mini profile.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261231000100_AddCardPictures")]
internal sealed class AddCardPictures : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE CardPictures (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, ContentType TEXT NOT NULL, Data BLOB NOT NULL, UpdatedUtc INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE CardPictures;");
}
