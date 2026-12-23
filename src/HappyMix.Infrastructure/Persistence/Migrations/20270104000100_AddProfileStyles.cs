using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>What fonts and nameplates cost, and whether profiles may have moving pictures.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270104000100_AddProfileStyles")]
internal sealed class AddProfileStyles : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE LookSettings ADD COLUMN FontPrice INTEGER NOT NULL DEFAULT 60;
        ALTER TABLE LookSettings ADD COLUMN PlatePrice INTEGER NOT NULL DEFAULT 100;
        ALTER TABLE LookSettings ADD COLUMN MovingPictures INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE LookSettings ADD COLUMN PictureMegabytes INTEGER NOT NULL DEFAULT 8;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE LookSettings DROP COLUMN PictureMegabytes;
        ALTER TABLE LookSettings DROP COLUMN MovingPictures;
        ALTER TABLE LookSettings DROP COLUMN PlatePrice;
        ALTER TABLE LookSettings DROP COLUMN FontPrice;
        """);
}
