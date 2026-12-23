using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Celebrations members add, the ones a server turned off, and members' vacations.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270106000100_AddCalendar")]
internal sealed class AddCalendar : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE Celebrations (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, AddedBy TEXT NOT NULL, Name TEXT NOT NULL, About TEXT NULL,
            Month INTEGER NOT NULL, Day INTEGER NOT NULL, Year INTEGER NULL);
        CREATE INDEX IX_Celebrations_Guild ON Celebrations (GuildId);
        CREATE TABLE HiddenCelebrations (GuildId TEXT NOT NULL, CelebrationId TEXT NOT NULL, PRIMARY KEY (GuildId, CelebrationId));
        CREATE TABLE Vacations (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, UserId TEXT NOT NULL, FirstDay TEXT NOT NULL, LastDay TEXT NOT NULL, Note TEXT NULL);
        CREATE INDEX IX_Vacations_Guild_LastDay ON Vacations (GuildId, LastDay);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE Vacations; DROP TABLE HiddenCelebrations; DROP TABLE Celebrations;");
}
