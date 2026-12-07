using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Outplayed clips posted in each server, for the clip library (OutplayedClips; Removed = 1 once an administrator took one
/// out), favourites (ClipFavorites: UserId "0" is the server's favourite, any other a member's own), and each game's
/// picture (ClipGameArt; ImageUrl null when the game has none).
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000200_AddOutplayedClips")]
internal sealed class AddOutplayedClips : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
        CREATE TABLE OutplayedClips (GuildId TEXT NOT NULL, ClipId TEXT NOT NULL, Game TEXT NOT NULL, GameName TEXT NOT NULL, Url TEXT NOT NULL,
            ChannelId TEXT NOT NULL, ViewChannelId TEXT NOT NULL, MessageId TEXT NOT NULL, AuthorId TEXT NOT NULL, PostedUtc INTEGER NOT NULL,
            VideoUrl TEXT NULL, ImageUrl TEXT NULL, LengthSeconds INTEGER NULL, Removed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (GuildId, ClipId));
        CREATE INDEX IX_OutplayedClips_Game ON OutplayedClips (GuildId, Game, PostedUtc);
        CREATE INDEX IX_OutplayedClips_Message ON OutplayedClips (GuildId, MessageId);
        CREATE TABLE ClipFavorites (GuildId TEXT NOT NULL, ClipId TEXT NOT NULL, UserId TEXT NOT NULL, PRIMARY KEY (GuildId, ClipId, UserId));
        CREATE INDEX IX_ClipFavorites_User ON ClipFavorites (GuildId, UserId);
        CREATE TABLE ClipGameArt (Game TEXT NOT NULL PRIMARY KEY, ImageUrl TEXT NULL, CheckedUtc INTEGER NOT NULL);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE ClipGameArt; DROP TABLE ClipFavorites; DROP TABLE OutplayedClips;");
}
