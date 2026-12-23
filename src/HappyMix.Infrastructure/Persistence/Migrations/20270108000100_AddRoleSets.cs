using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Which set of rights a role follows, how it looks on the dashboard, and which role a copy with fewer rights came from.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270108000100_AddRoleSets")]
internal sealed class AddRoleSets : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE RoleSets (GuildId TEXT NOT NULL, RoleId TEXT NOT NULL, Value TEXT NOT NULL, PRIMARY KEY (GuildId, RoleId));
        CREATE TABLE RoleLooks (GuildId TEXT NOT NULL, RoleId TEXT NOT NULL, Value TEXT NOT NULL, PRIMARY KEY (GuildId, RoleId));
        CREATE TABLE RoleCopies (GuildId TEXT NOT NULL, RoleId TEXT NOT NULL, Value TEXT NOT NULL, PRIMARY KEY (GuildId, RoleId));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE RoleCopies; DROP TABLE RoleLooks; DROP TABLE RoleSets;");
}
