using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Which roles profiles show, members' own roles, dismissed advice about roles and saved sets of rights.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270107000100_AddRoles")]
internal sealed class AddRoles : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE RoleDisplay (GuildId TEXT NOT NULL, RoleId TEXT NOT NULL, Shown INTEGER NOT NULL, PRIMARY KEY (GuildId, RoleId));
        CREATE TABLE PersonalRoles (GuildId TEXT NOT NULL, UserId TEXT NOT NULL, RoleId TEXT NOT NULL, PRIMARY KEY (GuildId, UserId));
        CREATE TABLE DismissedRoleAdvice (GuildId TEXT NOT NULL, Advice TEXT NOT NULL, PRIMARY KEY (GuildId, Advice));
        CREATE TABLE RolePresets (Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, Name TEXT NOT NULL, Rights TEXT NOT NULL);
        CREATE INDEX IX_RolePresets_Guild ON RolePresets (GuildId);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE RolePresets; DROP TABLE DismissedRoleAdvice; DROP TABLE PersonalRoles; DROP TABLE RoleDisplay;");
}
