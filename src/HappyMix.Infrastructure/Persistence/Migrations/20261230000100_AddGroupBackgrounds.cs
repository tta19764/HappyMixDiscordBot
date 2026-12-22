using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>A group can have a background next to its picture: GroupImages gets a kind (0 picture, 1 background).</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261230000100_AddGroupBackgrounds")]
internal sealed class AddGroupBackgrounds : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE GroupImagesNew (
            GuildId TEXT NOT NULL, GroupId TEXT NOT NULL, Kind INTEGER NOT NULL DEFAULT 0, ContentType TEXT NOT NULL, Data BLOB NOT NULL, UpdatedUtc INTEGER NOT NULL,
            PRIMARY KEY (GuildId, GroupId, Kind));
        INSERT INTO GroupImagesNew (GuildId, GroupId, ContentType, Data, UpdatedUtc) SELECT GuildId, GroupId, ContentType, Data, UpdatedUtc FROM GroupImages;
        DROP TABLE GroupImages;
        ALTER TABLE GroupImagesNew RENAME TO GroupImages;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE GroupImagesOld (
            GuildId TEXT NOT NULL, GroupId TEXT NOT NULL, ContentType TEXT NOT NULL, Data BLOB NOT NULL, UpdatedUtc INTEGER NOT NULL,
            PRIMARY KEY (GuildId, GroupId));
        INSERT INTO GroupImagesOld SELECT GuildId, GroupId, ContentType, Data, UpdatedUtc FROM GroupImages WHERE Kind = 0;
        DROP TABLE GroupImages;
        ALTER TABLE GroupImagesOld RENAME TO GroupImages;
        """);
}
