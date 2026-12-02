using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Activity tracking: voice seconds and message counts per server, member, channel and UTC day, and when tracking started.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261213000100_AddActivity")]
internal sealed class AddActivity : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ActivityGuilds (GuildId TEXT NOT NULL PRIMARY KEY, StartedUtc INTEGER NOT NULL);
        CREATE TABLE ActivityDaily (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, ChannelId TEXT NOT NULL, Day TEXT NOT NULL,
            VoiceSeconds INTEGER NOT NULL DEFAULT 0, Messages INTEGER NOT NULL DEFAULT 0, LastUtc INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (GuildId, UserId, ChannelId, Day));
        CREATE INDEX IX_ActivityDaily_GuildDay ON ActivityDaily (GuildId, Day);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE ActivityDaily; DROP TABLE ActivityGuilds;");
}
