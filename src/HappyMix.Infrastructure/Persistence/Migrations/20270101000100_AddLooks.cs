using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Frames, badges, name styles and card effects that members rent for coins.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270101000100_AddLooks")]
internal sealed class AddLooks : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE LookSettings (
            GuildId TEXT NOT NULL PRIMARY KEY, Enabled INTEGER NOT NULL, AdminsFree INTEGER NOT NULL, BadgePrice INTEGER NOT NULL, NamePrice INTEGER NOT NULL,
            FramePrice INTEGER NOT NULL, MovingFramePrice INTEGER NOT NULL, EffectPrice INTEGER NOT NULL);
        CREATE TABLE LookPrices (
            GuildId TEXT NOT NULL, LookId TEXT NOT NULL, Price INTEGER NULL, Hidden INTEGER NOT NULL,
            PRIMARY KEY (GuildId, LookId));
        CREATE TABLE LookRentals (
            Id INTEGER PRIMARY KEY AUTOINCREMENT, GuildId TEXT NOT NULL, UserId TEXT NOT NULL, LookId TEXT NOT NULL, Price INTEGER NOT NULL,
            StartedUtc INTEGER NOT NULL, PaidUntilUtc INTEGER NULL, Renews INTEGER NOT NULL, Worn INTEGER NOT NULL, GivenBy TEXT NULL, EndedUtc INTEGER NULL);
        CREATE UNIQUE INDEX IX_LookRentals_Active ON LookRentals (GuildId, UserId, LookId) WHERE EndedUtc IS NULL;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE LookRentals; DROP TABLE LookPrices; DROP TABLE LookSettings;");
}
