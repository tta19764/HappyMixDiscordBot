using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// The CS2 utility library: one row per video (a TikTok or Instagram lineup) and the position names a server added on
/// top of the built-in callouts, and which channel holds which map's videos. A video is stored once per server,
/// whatever link or mirror it came from.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261210000100_AddUtilityClips")]
internal sealed class AddUtilityClips : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE UtilityClips (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, Provider TEXT NOT NULL, VideoKey TEXT NOT NULL, Url TEXT NOT NULL,
            Map TEXT NOT NULL, Side TEXT NULL, Kind TEXT NULL, Landing TEXT NULL, ThrowFrom TEXT NULL,
            ChannelId TEXT NULL, MessageId TEXT NULL, AddedBy TEXT NOT NULL, AddedUtc INTEGER NOT NULL);
        CREATE UNIQUE INDEX IX_UtilityClips_Video ON UtilityClips (GuildId, Provider, VideoKey);
        CREATE TABLE UtilityPositions (
            GuildId TEXT NOT NULL, Map TEXT NOT NULL, Name TEXT NOT NULL COLLATE NOCASE, AddedBy TEXT NOT NULL,
            PRIMARY KEY (GuildId, Map, Name));
        CREATE TABLE UtilityChannels (
            GuildId TEXT NOT NULL, ChannelId TEXT NOT NULL, Map TEXT NOT NULL, PRIMARY KEY (GuildId, ChannelId));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE UtilityChannels;
        DROP TABLE UtilityPositions;
        DROP TABLE UtilityClips;
        """);
}
