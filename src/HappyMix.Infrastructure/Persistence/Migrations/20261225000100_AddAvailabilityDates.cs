using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Dates on which a member's one-off hours replace their weekly ones. Day is DateOnly.DayNumber in the server's time zone.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261225000100_AddAvailabilityDates")]
internal sealed class AddAvailabilityDates : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE AvailabilityDates (GuildId TEXT NOT NULL, UserId TEXT NOT NULL, Day INTEGER NOT NULL, PRIMARY KEY (GuildId, UserId, Day));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE AvailabilityDates;");
}
