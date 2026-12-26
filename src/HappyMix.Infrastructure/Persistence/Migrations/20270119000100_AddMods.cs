using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Shared lists of Barotrauma mods. A list without a group (GroupId '') is the server's.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20270119000100_AddMods")]
internal sealed class AddMods : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ModListItems (GuildId TEXT NOT NULL, GroupId TEXT NOT NULL, ModId TEXT NOT NULL, AddedBy TEXT NOT NULL, AddedAt INTEGER NOT NULL, Place INTEGER NOT NULL, PRIMARY KEY (GuildId, GroupId, ModId));
        CREATE TABLE ModVotes (GuildId TEXT NOT NULL, GroupId TEXT NOT NULL, ModId TEXT NOT NULL, UserId TEXT NOT NULL, IsFor INTEGER NOT NULL, PRIMARY KEY (GuildId, GroupId, ModId, UserId));
        CREATE TABLE ModOwners (GuildId TEXT NOT NULL, UserId TEXT NOT NULL, ModId TEXT NOT NULL, PRIMARY KEY (GuildId, UserId, ModId));
        CREATE TABLE ModNotes (Id TEXT NOT NULL PRIMARY KEY, GuildId TEXT NOT NULL, GroupId TEXT NOT NULL, ModId TEXT NOT NULL, UserId TEXT NOT NULL, Text TEXT NOT NULL, At INTEGER NOT NULL);
        CREATE INDEX IX_ModNotes_List ON ModNotes (GuildId, GroupId);
        CREATE TABLE ModCollections (GuildId TEXT NOT NULL, GroupId TEXT NOT NULL, CollectionId TEXT NOT NULL, Mods TEXT NOT NULL, CheckedAt INTEGER NOT NULL, PRIMARY KEY (GuildId, GroupId));
        CREATE TABLE WorkshopMods (Id TEXT NOT NULL PRIMARY KEY, Data TEXT NOT NULL, CheckedAt INTEGER NOT NULL);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DROP TABLE WorkshopMods; DROP TABLE ModCollections; DROP TABLE ModNotes; DROP TABLE ModOwners; DROP TABLE ModVotes; DROP TABLE ModListItems;");
}
