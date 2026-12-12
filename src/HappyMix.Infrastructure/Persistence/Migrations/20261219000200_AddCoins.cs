using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace HappyMix.Infrastructure.Persistence.Migrations;

/// <summary>Coins: each server's settings, every change to a member's coins, the paid-for activity, the shop, rented roles and bets.</summary>
[DbContext(typeof(HappyMixDbContext))]
[Migration("20261219000200_AddCoins")]
internal sealed class AddCoins : Migration
{
    protected override void BuildTargetModel(ModelBuilder modelBuilder) => AddSeriesDecline.BuildModel(modelBuilder);

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE CoinSettings (
            GuildId TEXT NOT NULL PRIMARY KEY,
            Enabled INTEGER NOT NULL DEFAULT 0,
            VoicePerHour INTEGER NOT NULL DEFAULT 10,
            PerMessage INTEGER NOT NULL DEFAULT 1,
            MessagesPerDay INTEGER NOT NULL DEFAULT 30,
            PenaltyChannelId TEXT NOT NULL DEFAULT '0'
        );
        CREATE TABLE CoinLedger (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            Amount INTEGER NOT NULL,
            Kind TEXT NOT NULL,
            Note TEXT NULL,
            ByUserId TEXT NULL,
            AtUtc INTEGER NOT NULL,
            DayKey TEXT NULL
        );
        CREATE INDEX IX_CoinLedger_Member ON CoinLedger (GuildId, UserId);
        CREATE UNIQUE INDEX IX_CoinLedger_Day ON CoinLedger (GuildId, UserId, Kind, DayKey) WHERE DayKey IS NOT NULL;
        CREATE TABLE CoinPaid (
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            Day TEXT NOT NULL,
            VoiceSeconds INTEGER NOT NULL,
            Messages INTEGER NOT NULL,
            PRIMARY KEY (GuildId, UserId, Day)
        );
        CREATE TABLE CoinShopRoles (
            GuildId TEXT NOT NULL,
            RoleId TEXT NOT NULL,
            PricePerHour INTEGER NOT NULL,
            PRIMARY KEY (GuildId, RoleId)
        );
        CREATE TABLE CoinRentals (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            RoleId TEXT NOT NULL,
            PricePerHour INTEGER NOT NULL,
            StartedUtc INTEGER NOT NULL,
            PaidUntilUtc INTEGER NOT NULL,
            EndedUtc INTEGER NULL
        );
        CREATE INDEX IX_CoinRentals_Open ON CoinRentals (EndedUtc);
        CREATE TABLE CoinBets (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            GuildId TEXT NOT NULL,
            UserId TEXT NOT NULL,
            Game INTEGER NOT NULL,
            MatchId INTEGER NOT NULL,
            TeamId INTEGER NOT NULL,
            TeamName TEXT NOT NULL,
            Amount INTEGER NOT NULL,
            AtUtc INTEGER NOT NULL,
            MatchName TEXT NOT NULL,
            BeginUtc INTEGER NULL,
            Payout INTEGER NULL,
            SettledUtc INTEGER NULL
        );
        CREATE UNIQUE INDEX IX_CoinBets_One ON CoinBets (GuildId, UserId, Game, MatchId);
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TABLE CoinBets; DROP TABLE CoinRentals; DROP TABLE CoinShopRoles; DROP TABLE CoinPaid; DROP TABLE CoinLedger; DROP TABLE CoinSettings;
        """);
}
