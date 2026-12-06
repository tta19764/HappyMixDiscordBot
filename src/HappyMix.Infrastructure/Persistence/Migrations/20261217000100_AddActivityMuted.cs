using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Time a member spends muted in voice (ActivityDaily.MutedSeconds), part of their voice time; earlier days count none.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261217000100_AddActivityMuted")]
internal sealed class AddActivityMuted : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("ALTER TABLE ActivityDaily ADD COLUMN MutedSeconds INTEGER NOT NULL DEFAULT 0;");

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("ALTER TABLE ActivityDaily DROP COLUMN MutedSeconds;");
}
