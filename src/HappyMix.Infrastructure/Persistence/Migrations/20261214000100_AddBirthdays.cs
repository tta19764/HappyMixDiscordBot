using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Birthdays set on the Profile page: day and month, and an optional year only the person sees.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261214000100_AddBirthdays")]
internal sealed class AddBirthdays : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(
        "CREATE TABLE UserBirthdays (UserId TEXT NOT NULL PRIMARY KEY, Month INTEGER NOT NULL, Day INTEGER NOT NULL, Year INTEGER NULL);");

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE UserBirthdays;");
}
