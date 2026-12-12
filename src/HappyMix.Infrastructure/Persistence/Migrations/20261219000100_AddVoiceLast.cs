using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Also forgets the games that found no picture on Steam, so they're looked up again with Discord's game icons.
/// Each member's last voice join and last time seen in voice. Time before this table only has daily totals, so it starts
/// with the last update of a day the member spent in voice, and no join time.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000100_AddVoiceLast")]
internal sealed class AddVoiceLast : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE VoiceLast (
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            JoinedUtc INTEGER NULL,
            SeenUtc INTEGER NULL,
            PRIMARY KEY (GuildId, UserId)
        );
        INSERT INTO VoiceLast (GuildId, UserId, JoinedUtc, SeenUtc)
        SELECT GuildId, UserId, NULL, MAX(LastUtc) FROM ActivityDaily WHERE VoiceSeconds > 0 GROUP BY GuildId, UserId;
        -- Games Steam had no picture for are looked up again, now also in Discord's list of games.
        DELETE FROM ClipGameArt WHERE ImageUrl IS NULL;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE VoiceLast;");
}
