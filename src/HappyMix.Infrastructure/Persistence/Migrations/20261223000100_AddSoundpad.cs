using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// The soundpad: each server's choices, its sounds (Ogg Opus kept in the database, with an optional picture and Discord emoji), members it's turned off for, and
/// every sound played or call of the bot, for limits and the administrators' log.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261223000100_AddSoundpad")]
internal sealed class AddSoundpad : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE SoundpadSettings (
            GuildId TEXT NOT NULL PRIMARY KEY, Enabled INTEGER NOT NULL, WhoCanCall TEXT NOT NULL, CallPrice INTEGER NOT NULL,
            StayInChannel INTEGER NOT NULL, IdleMinutes INTEGER NOT NULL, LeaveWhenAlone INTEGER NOT NULL, CooldownSeconds INTEGER NOT NULL,
            MaxPerMinute INTEGER NOT NULL, MaxSeconds INTEGER NOT NULL, QueueSize INTEGER NOT NULL, MustBeInChannel INTEGER NOT NULL,
            AdminsPlayFree INTEGER NOT NULL, MoveBusyBot INTEGER NOT NULL, Volume INTEGER NOT NULL, LastChannelId TEXT NOT NULL);
        CREATE TABLE Sounds (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, Name TEXT NOT NULL, Price INTEGER NOT NULL, Volume INTEGER NOT NULL,
            Enabled INTEGER NOT NULL, DurationMs INTEGER NOT NULL, Audio BLOB NOT NULL, CreatedBy TEXT NOT NULL, CreatedUtc INTEGER NOT NULL,
            Plays INTEGER NOT NULL, Emoji TEXT NULL, Picture BLOB NULL, PictureType TEXT NULL);
        CREATE INDEX IX_Sounds_Guild ON Sounds (GuildId);
        CREATE TABLE SoundpadBans (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, ByUserId TEXT NOT NULL, AtUtc INTEGER NOT NULL, Reason TEXT NULL,
            PRIMARY KEY (GuildId, UserId));
        CREATE TABLE SoundPlays (
            Id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, GuildId TEXT NOT NULL, UserId TEXT NOT NULL, SoundId TEXT NULL, Name TEXT NOT NULL,
            Price INTEGER NOT NULL, AtMs INTEGER NOT NULL, Played INTEGER NOT NULL);
        CREATE INDEX IX_SoundPlays_Guild ON SoundPlays (GuildId, AtMs);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE SoundPlays; DROP TABLE SoundpadBans; DROP TABLE Sounds; DROP TABLE SoundpadSettings;");
}
