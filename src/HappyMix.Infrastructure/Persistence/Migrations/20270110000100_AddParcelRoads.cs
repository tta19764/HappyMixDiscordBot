using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>The last road seen of each parcel, as JSON.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270110000100_AddParcelRoads")]
internal sealed class AddParcelRoads : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE Parcels ADD COLUMN Road TEXT NULL;");

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("ALTER TABLE Parcels DROP COLUMN Road;");
}
