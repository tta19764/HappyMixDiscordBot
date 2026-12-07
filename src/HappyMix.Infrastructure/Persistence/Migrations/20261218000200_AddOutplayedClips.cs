using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Outplayed clips posted in each server, for the clip library (OutplayedClips).</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000200_AddOutplayedClips")]
internal sealed class AddOutplayedClips : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
        CREATE TABLE OutplayedClips (GuildId TEXT NOT NULL, ClipId TEXT NOT NULL, Game TEXT NOT NULL, GameName TEXT NOT NULL, Url TEXT NOT NULL,
            ChannelId TEXT NOT NULL, MessageId TEXT NOT NULL, AuthorId TEXT NOT NULL, PostedUtc INTEGER NOT NULL, VideoUrl TEXT NULL, ImageUrl TEXT NULL,
            PRIMARY KEY (GuildId, ClipId));
        CREATE INDEX IX_OutplayedClips_Game ON OutplayedClips (GuildId, Game, PostedUtc);
        CREATE INDEX IX_OutplayedClips_Message ON OutplayedClips (GuildId, MessageId);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE OutplayedClips;");
}
