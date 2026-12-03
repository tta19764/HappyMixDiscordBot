using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// A voice channel's time counts once while anyone is in it (ActivityChannelDaily), instead of adding up everyone's time.
/// Days counted before keep the longest single member's time in each channel, which is never more than the real figure.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261215000100_AddActivityChannelVoice")]
internal sealed class AddActivityChannelVoice : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ActivityChannelDaily (
            GuildId TEXT NOT NULL, ChannelId TEXT NOT NULL, Day TEXT NOT NULL,
            VoiceSeconds INTEGER NOT NULL DEFAULT 0, LastUtc INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (GuildId, ChannelId, Day));
        INSERT INTO ActivityChannelDaily (GuildId, ChannelId, Day, VoiceSeconds, LastUtc)
            SELECT GuildId, ChannelId, Day, MAX(VoiceSeconds), MAX(LastUtc) FROM ActivityDaily WHERE VoiceSeconds > 0 GROUP BY GuildId, ChannelId, Day;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE ActivityChannelDaily;");
}
