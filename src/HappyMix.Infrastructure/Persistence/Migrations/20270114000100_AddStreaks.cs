using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>What members want to do every day, when they are reminded, and the days they did it.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270114000100_AddStreaks")]
internal sealed class AddStreaks : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE Streaks (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, UserId TEXT NOT NULL, Name TEXT NOT NULL, FirstAt INTEGER NOT NULL, Every INTEGER NOT NULL,
            Target TEXT NOT NULL, ChannelId TEXT NULL, Enabled INTEGER NOT NULL, StartDays INTEGER NOT NULL, StartDay TEXT NOT NULL,
            RemindedAt INTEGER NULL, MessageChannelId TEXT NULL, MessageId TEXT NULL);
        CREATE INDEX IX_Streaks_Member ON Streaks (GuildId, UserId);
        CREATE TABLE StreakDays (
            StreakId TEXT NOT NULL REFERENCES Streaks (Id) ON DELETE CASCADE, Day TEXT NOT NULL,
            PRIMARY KEY (StreakId, Day));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE StreakDays; DROP TABLE Streaks;");
}
