using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Backgrounds that administrators add for everyone's profile.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270109000100_AddServerBackgrounds")]
internal sealed class AddServerBackgrounds : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ServerBackgrounds (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, Name TEXT NOT NULL, ContentType TEXT NOT NULL, Data BLOB NOT NULL, UpdatedUtc INTEGER NOT NULL);
        CREATE INDEX IX_ServerBackgrounds_GuildId ON ServerBackgrounds (GuildId);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE ServerBackgrounds;");
}
