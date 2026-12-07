using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Several birthday message times per person (BirthdayAlerts keyed by DaysBefore too), and each sent message noted per
/// time (BirthdayAlertsSent.DaysBefore). Messages already sent keep the time the person had chosen.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000300_AddBirthdayAlertTimes")]
internal sealed class AddBirthdayAlertTimes : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
        CREATE TABLE BirthdayAlertsSentNew (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, BirthdayUserId TEXT NOT NULL, Year INTEGER NOT NULL, DaysBefore INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId, BirthdayUserId, Year, DaysBefore));
        INSERT INTO BirthdayAlertsSentNew (GuildId, UserId, BirthdayUserId, Year, DaysBefore)
            SELECT s.GuildId, s.UserId, s.BirthdayUserId, s.Year,
                COALESCE((SELECT a.DaysBefore FROM BirthdayAlerts a WHERE a.GuildId = s.GuildId AND a.UserId = s.UserId), 0)
            FROM BirthdayAlertsSent s;
        DROP TABLE BirthdayAlertsSent;
        ALTER TABLE BirthdayAlertsSentNew RENAME TO BirthdayAlertsSent;
        CREATE TABLE BirthdayAlertsNew (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, DaysBefore INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId, DaysBefore));
        INSERT INTO BirthdayAlertsNew (GuildId, UserId, DaysBefore) SELECT GuildId, UserId, DaysBefore FROM BirthdayAlerts;
        DROP TABLE BirthdayAlerts;
        ALTER TABLE BirthdayAlertsNew RENAME TO BirthdayAlerts;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("""
        CREATE TABLE BirthdayAlertsOld (GuildId TEXT NOT NULL, UserId TEXT NOT NULL, DaysBefore INTEGER NOT NULL, PRIMARY KEY (GuildId, UserId));
        INSERT OR IGNORE INTO BirthdayAlertsOld SELECT GuildId, UserId, MIN(DaysBefore) FROM BirthdayAlerts GROUP BY GuildId, UserId;
        DROP TABLE BirthdayAlerts;
        ALTER TABLE BirthdayAlertsOld RENAME TO BirthdayAlerts;
        CREATE TABLE BirthdayAlertsSentOld (GuildId TEXT NOT NULL, UserId TEXT NOT NULL, BirthdayUserId TEXT NOT NULL, Year INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId, BirthdayUserId, Year));
        INSERT OR IGNORE INTO BirthdayAlertsSentOld SELECT GuildId, UserId, BirthdayUserId, Year FROM BirthdayAlertsSent;
        DROP TABLE BirthdayAlertsSent;
        ALTER TABLE BirthdayAlertsSentOld RENAME TO BirthdayAlertsSent;
        """);
}
