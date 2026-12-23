using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Nova Poshta parcels members follow, and each member's phone and key (both encrypted) and choice of messages.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270105000100_AddParcels")]
internal sealed class AddParcels : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE Parcels (
            Id TEXT NOT NULL PRIMARY KEY, UserId TEXT NOT NULL, GuildId TEXT NOT NULL, Number TEXT NOT NULL, Label TEXT NULL, Phone TEXT NULL,
            ByKey INTEGER NOT NULL DEFAULT 0, Removed INTEGER NOT NULL DEFAULT 0, AddedUtc INTEGER NOT NULL, ChangedUtc INTEGER NOT NULL, CheckedUtc INTEGER NULL,
            Phase INTEGER NOT NULL, State TEXT NOT NULL);
        CREATE UNIQUE INDEX IX_Parcels_User_Number ON Parcels (UserId, Number);
        CREATE TABLE ParcelUsers (
            UserId TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, Phone TEXT NULL, ApiKey TEXT NULL, KeyRejected INTEGER NOT NULL DEFAULT 0,
            KeyCheckedUtc INTEGER NULL, News INTEGER NOT NULL DEFAULT 31, Dm INTEGER NOT NULL DEFAULT 1, Bell INTEGER NOT NULL DEFAULT 1);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE ParcelUsers; DROP TABLE Parcels;");
}
