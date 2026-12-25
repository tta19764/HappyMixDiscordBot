using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>The Google Maps link of a place, which opens the place itself and not only its point.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270115000100_AddPlaceLinks")]
internal sealed class AddPlaceLinks : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE Places ADD COLUMN Link TEXT NULL;");

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE Places DROP COLUMN Link;");
}
