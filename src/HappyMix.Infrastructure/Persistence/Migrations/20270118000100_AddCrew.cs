using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Who plays which job in Barotrauma, and the Discord roles of the jobs.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270118000100_AddCrew")]
internal sealed class AddCrew : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE CrewMembers (GuildId TEXT NOT NULL, UserId TEXT NOT NULL, Jobs TEXT NOT NULL, PRIMARY KEY (GuildId, UserId));
        CREATE TABLE CrewRoles (GuildId TEXT NOT NULL, Job TEXT NOT NULL, RoleId TEXT NOT NULL, Made INTEGER NOT NULL, PRIMARY KEY (GuildId, Job));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE CrewRoles; DROP TABLE CrewMembers;");
}
