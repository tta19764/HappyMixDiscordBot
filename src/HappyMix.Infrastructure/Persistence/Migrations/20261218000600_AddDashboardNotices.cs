using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// The dashboard's bell: notices per server for one member, everyone ("0") or the administrators ("1"), with an optional
/// key that keeps a notice from repeating, and how far each member has read.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000600_AddDashboardNotices")]
internal sealed class AddDashboardNotices : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE DashboardNotices (
            Id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
            GuildId TEXT NOT NULL,
            Audience TEXT NOT NULL,
            Kind TEXT NOT NULL,
            Args TEXT NOT NULL,
            Url TEXT NULL,
            CreatedUtc INTEGER NOT NULL,
            Key TEXT NULL
        );
        CREATE INDEX IX_DashboardNotices_Guild ON DashboardNotices (GuildId, Audience, Id);
        CREATE UNIQUE INDEX IX_DashboardNotices_Key ON DashboardNotices (GuildId, Key) WHERE Key IS NOT NULL;
        CREATE TABLE DashboardNoticeReads (
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            ReadUpTo INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId)
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE DashboardNoticeReads;
        DROP TABLE DashboardNotices;
        """);
}
