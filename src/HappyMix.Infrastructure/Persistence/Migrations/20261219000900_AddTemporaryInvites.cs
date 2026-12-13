using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Temporary invites: links whose joiners are temporary at once. Newcomers.WaitForVoice keeps such a member until they have
/// been in voice and left it.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000900_AddTemporaryInvites")]
internal sealed class AddTemporaryInvites : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE TemporaryInvites (
            GuildId TEXT NOT NULL,
            Code TEXT NOT NULL,
            ChannelId TEXT NOT NULL,
            CreatedBy TEXT NOT NULL,
            CreatedUtc INTEGER NOT NULL,
            ExpiresUtc INTEGER NULL,
            MaxUses INTEGER NOT NULL,
            Uses INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (GuildId, Code)
        );
        ALTER TABLE Newcomers ADD COLUMN WaitForVoice INTEGER NOT NULL DEFAULT 0;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE Newcomers DROP COLUMN WaitForVoice;
        DROP TABLE TemporaryInvites;
        """);
}
