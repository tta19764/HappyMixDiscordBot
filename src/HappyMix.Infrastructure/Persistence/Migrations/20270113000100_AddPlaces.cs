using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Places members have visited, their visits with a review, and who was there with them.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270113000100_AddPlaces")]
internal sealed class AddPlaces : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE Places (
            Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, AddedBy TEXT NOT NULL, Name TEXT NOT NULL, Kind TEXT NOT NULL, Price INTEGER NULL,
            Latitude REAL NOT NULL, Longitude REAL NOT NULL);
        CREATE INDEX IX_Places_Guild ON Places (GuildId);
        CREATE TABLE PlaceVisits (
            Id TEXT NOT NULL PRIMARY KEY, PlaceId TEXT NOT NULL REFERENCES Places (Id) ON DELETE CASCADE, UserId TEXT NOT NULL,
            Day TEXT NOT NULL, Stars INTEGER NOT NULL, Text TEXT NULL);
        CREATE INDEX IX_PlaceVisits_Place ON PlaceVisits (PlaceId);
        CREATE TABLE PlaceCompanions (
            VisitId TEXT NOT NULL REFERENCES PlaceVisits (Id) ON DELETE CASCADE, UserId TEXT NOT NULL, HasLeft INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (VisitId, UserId));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE PlaceCompanions; DROP TABLE PlaceVisits; DROP TABLE Places;");
}
