using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>
/// The join queue: each member who joined a server, the administrators' decision (Status 0 pending, 1 regular,
/// 2 temporary, 3 left before a decision) and, for temporary members, when they were removed.
/// </summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261218000500_AddNewcomers")]
internal sealed class AddNewcomers : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE Newcomers (
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            Name TEXT NOT NULL,
            Username TEXT NULL,
            AvatarUrl TEXT NULL,
            JoinedUtc INTEGER NOT NULL,
            Status INTEGER NOT NULL DEFAULT 0,
            WasTemporary INTEGER NOT NULL DEFAULT 0,
            DecidedBy TEXT NULL,
            DecidedUtc INTEGER NULL,
            RemovedUtc INTEGER NULL,
            LeftThemself INTEGER NOT NULL DEFAULT 0,
            Error TEXT NULL,
            PRIMARY KEY (GuildId, UserId)
        );
        CREATE INDEX IX_Newcomers_Status ON Newcomers (Status, RemovedUtc);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE Newcomers;");
}
