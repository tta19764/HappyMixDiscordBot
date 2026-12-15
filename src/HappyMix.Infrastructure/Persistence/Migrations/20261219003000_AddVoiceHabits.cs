using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Voice habits: weighted minutes in voice per member and UTC hour (the heat map and "usually in voice"), hours a member
/// works while in voice, and when a change of availability was last suggested.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219003000_AddVoiceHabits")]
internal sealed class AddVoiceHabits : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE VoiceHours (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, HourUtc INTEGER NOT NULL, Minutes REAL NOT NULL,
            PRIMARY KEY (GuildId, UserId, HourUtc));
        CREATE INDEX IX_VoiceHours_Hour ON VoiceHours (HourUtc);
        CREATE TABLE VoiceWorkHours (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, UserId TEXT NOT NULL, Day INTEGER NOT NULL,
            StartMinute INTEGER NOT NULL, EndMinute INTEGER NOT NULL, TimeZone TEXT NOT NULL);
        CREATE INDEX IX_VoiceWorkHours_User ON VoiceWorkHours (GuildId, UserId);
        CREATE TABLE VoiceSuggestions (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, SuggestedUtc INTEGER NOT NULL, DismissedUtc INTEGER NULL,
            PRIMARY KEY (GuildId, UserId));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE VoiceSuggestions; DROP TABLE VoiceWorkHours; DROP TABLE VoiceHours;");
}
