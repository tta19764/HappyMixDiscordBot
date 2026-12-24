using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Sign-ins of the phone app: a hash of each token and whose it is.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270111000100_AddPhoneSignIns")]
internal sealed class AddPhoneSignIns : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE PhoneSignIns (
            TokenHash TEXT NOT NULL PRIMARY KEY,
            UserId TEXT NOT NULL,
            CreatedUtc INTEGER NOT NULL,
            UsedUtc INTEGER NOT NULL
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE PhoneSignIns;");
}
