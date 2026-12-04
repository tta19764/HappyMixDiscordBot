using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// Group pictures (GroupImages), who wants a message about other members' birthdays and how many days before
/// (BirthdayAlerts), and which of those messages were sent (BirthdayAlertsSent) so nobody gets one twice.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261216000100_AddGroupImagesAndBirthdayAlerts")]
internal sealed class AddGroupImagesAndBirthdayAlerts : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE GroupImages (
            GuildId TEXT NOT NULL, GroupId TEXT NOT NULL, ContentType TEXT NOT NULL, Data BLOB NOT NULL, UpdatedUtc INTEGER NOT NULL,
            PRIMARY KEY (GuildId, GroupId));
        CREATE TABLE BirthdayAlerts (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, DaysBefore INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId));
        CREATE TABLE BirthdayAlertsSent (
            GuildId TEXT NOT NULL, UserId TEXT NOT NULL, BirthdayUserId TEXT NOT NULL, Year INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId, BirthdayUserId, Year));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE BirthdayAlertsSent; DROP TABLE BirthdayAlerts; DROP TABLE GroupImages;");
}
