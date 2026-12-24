using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Where a signed-in phone gets notifications, which signing out deletes, and what each person wants there.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270112000100_AddPhonePushes")]
internal sealed class AddPhonePushes : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE PhonePushes (
            TokenHash TEXT NOT NULL PRIMARY KEY REFERENCES PhoneSignIns (TokenHash) ON DELETE CASCADE,
            Address TEXT NOT NULL UNIQUE,
            Language TEXT NOT NULL
        );
        CREATE TABLE PushChoices (
            UserId TEXT NOT NULL PRIMARY KEY,
            Kinds TEXT NOT NULL,
            Repeats INTEGER NOT NULL
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE PushChoices; DROP TABLE PhonePushes;");
}
