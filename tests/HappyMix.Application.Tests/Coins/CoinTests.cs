using HappyMix.Application;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Coins;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Domain.Esports;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Coins;

public sealed class CoinTests
{
    private const ulong Guild = 1, Ann = 10, Bob = 11, Cat = 12, Role = 500;

    [Fact]
    public void PayoutsShareThePoolByStakeAndGiveStakesBackWhenOneSideIsEmpty()
    {
        CoinBet Bet(long id, long team, long amount) => new(id, Guild, (ulong)id, 1, 7, team, "T", amount, default, "A vs B", null);
        var bets = new[] { Bet(1, 100, 30), Bet(2, 100, 10), Bet(3, 200, 60) };
        Assert.Equal(new Dictionary<long, long> { [1] = 75, [2] = 25, [3] = 0 }, CoinRules.Payouts(bets, 100));
        Assert.Equal(new Dictionary<long, long> { [1] = 30, [2] = 10, [3] = 60 }, CoinRules.Payouts(bets, null));
        Assert.Equal(new Dictionary<long, long> { [1] = 30, [2] = 10 }, CoinRules.Payouts(bets[..2], 100));
    }

    [Fact]
    public async Task ActivityIsPaidOnceWithMessagesCappedPerDay()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Store.SaveSettingsAsync(new CoinSettings(Guild, true, VoicePerHour: 10, PerMessage: 1, MessagesPerDay: 3));
        var activity = fixture.Database.Services.GetRequiredService<IActivityStore>();
        var now = fixture.Clock.UtcNow;
        await activity.AddVoiceAsync(Guild, Ann, 100, now.AddHours(-2), now.AddMinutes(-30)); // 90 minutes
        for (int i = 0; i < 5; i++)
            await activity.AddMessageAsync(Guild, Ann, 200, now.AddMinutes(-i));
        await activity.AddMessageAsync(Guild, Bob, 200, now);

        await fixture.Sender.Send(new PayActivityCommand(Guild, [Ann]));
        await fixture.Sender.Send(new PayActivityCommand(Guild, [Ann]));
        Assert.Equal(15 + 3, await fixture.Store.BalanceAsync(Guild, Ann));
        Assert.Equal(0, await fixture.Store.BalanceAsync(Guild, Bob)); // not one of the people paid

        await activity.AddVoiceAsync(Guild, Ann, 100, now.AddMinutes(-30), now); // 30 more minutes
        await fixture.Sender.Send(new PayActivityCommand(Guild, [Ann]));
        Assert.Equal(20 + 3, await fixture.Store.BalanceAsync(Guild, Ann));
        Assert.Single(await fixture.Store.HistoryAsync(Guild, Ann, "activity", 10)); // one row per day
    }

    [Fact]
    public async Task RentalsChargeEachHourAndEndWhenCoinsRunOut()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Store.SaveSettingsAsync(new CoinSettings(Guild, true));
        await fixture.Store.SetShopRoleAsync(Guild, Role, 40);
        await fixture.Store.AddAsync(Guild, Ann, 100, "activity", null, null, fixture.Clock.UtcNow, false);

        Assert.True((await fixture.Sender.Send(new RentRoleCommand(Guild, Bob, Role))).IsFailure); // no coins
        var rental = await fixture.Sender.Send(new RentRoleCommand(Guild, Ann, Role));
        Assert.True(rental.IsSuccess);
        Assert.True((await fixture.Sender.Send(new RentRoleCommand(Guild, Ann, Role))).IsFailure); // already rented
        Assert.Equal(60, await fixture.Store.BalanceAsync(Guild, Ann));

        fixture.Clock.Advance(TimeSpan.FromMinutes(30));
        Assert.Empty((await fixture.Sender.Send(new ChargeRentalsCommand())).Value);
        fixture.Clock.Advance(TimeSpan.FromMinutes(31));
        Assert.Empty((await fixture.Sender.Send(new ChargeRentalsCommand())).Value);
        Assert.Equal(20, await fixture.Store.BalanceAsync(Guild, Ann));
        fixture.Clock.Advance(TimeSpan.FromHours(1));
        var ended = Assert.Single((await fixture.Sender.Send(new ChargeRentalsCommand())).Value);
        Assert.Equal(rental.Value.Id, ended.Id);
        Assert.Equal(20, await fixture.Store.BalanceAsync(Guild, Ann));
        Assert.Empty(await fixture.Store.RentalsAsync(Guild, true));
    }

    [Fact]
    public async Task PenaltiesTakeAtMostTheBalanceSoItNeverGoesBelowZero()
    {
        using var fixture = await Fixture.CreateAsync();
        Assert.True((await fixture.Sender.Send(new PenalizeCommand(Guild, Ann, 50, "  ", Bob))).IsFailure);
        await fixture.Store.AddAsync(Guild, Ann, 30, "activity", null, null, fixture.Clock.UtcNow, false);

        Assert.Equal(new CoinPenalty(20, 10), (await fixture.Sender.Send(new PenalizeCommand(Guild, Ann, 20, " Spam ", Bob))).Value);
        Assert.Equal(new CoinPenalty(10, 0), (await fixture.Sender.Send(new PenalizeCommand(Guild, Ann, 50, "Spam again", Bob))).Value);
        // With nothing left, the penalty is still on record but takes nothing.
        Assert.Equal(new CoinPenalty(0, 0), (await fixture.Sender.Send(new PenalizeCommand(Guild, Ann, 50, "And again", Bob))).Value);

        var entries = await fixture.Store.HistoryAsync(Guild, null, "penalty", 10);
        Assert.Equal([-20L, -10L, 0L], entries.OrderBy(entry => entry.Id).Select(entry => entry.Amount));
        Assert.Contains(entries, entry => (entry.Note, entry.By) == ("Spam", (ulong?)Bob));
        Assert.Equal(0, await fixture.Store.BalanceAsync(Guild, Ann));
    }

    [Fact]
    public async Task BetsArePaidWhenTheSeriesFinishes()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Store.SaveSettingsAsync(new CoinSettings(Guild, true));
        foreach (ulong user in new[] { Ann, Bob, Cat })
            await fixture.Store.AddAsync(Guild, user, 100, "activity", null, null, fixture.Clock.UtcNow, false);
        var match = new EsportsMatch(7, "A vs B", fixture.Clock.UtcNow.AddHours(1), "not_started", "Major", "Playoffs",
            [new EsportsOpponent(100, "A"), new EsportsOpponent(200, "B")], [], [], null);

        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Ann, match, 100, 30))).IsSuccess);
        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Bob, match, 200, 60))).IsSuccess);
        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Ann, match, 200, 10))).IsSuccess); // the other team too
        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Ann, match, 100, 20))).IsSuccess); // and again
        Assert.Equal(40, await fixture.Store.BalanceAsync(Guild, Ann));
        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Cat, match, 100, 500))).IsFailure); // too poor
        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Cat, match, 300, 5))).IsFailure); // not a team of the series

        // Coefficients: everything staked (120) over what's on the team; a dash for a team nobody backed.
        var placed = await fixture.Store.BetsOnAsync(Guild, (int)match.Game, match.Id);
        Assert.Equal([Bob, Ann, Ann, Ann], placed.Select(bet => bet.UserId)); // biggest first
        Assert.Equal(("×2.40", "×1.71"), (CoinRules.FormatOdds(CoinRules.Odds(placed, 100)), CoinRules.FormatOdds(CoinRules.Odds(placed, 200))));
        Assert.Equal("—", CoinRules.FormatOdds(CoinRules.Odds(placed, 300)));
        Assert.Empty(await fixture.Store.BetsOnAsync(Guild, (int)match.Game, 8));

        fixture.Clock.Advance(TimeSpan.FromHours(2));
        fixture.Esports.Result = match with { Status = "running" };
        Assert.Empty((await fixture.Sender.Send(new SettleBetsCommand())).Value);
        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Cat, match, 100, 5))).IsFailure); // started

        fixture.Esports.Result = match with { Status = "finished", WinnerId = 100 };
        Assert.Equal(4, (await fixture.Sender.Send(new SettleBetsCommand())).Value.Count);
        Assert.Equal(40 + 72 + 48, await fixture.Store.BalanceAsync(Guild, Ann)); // both bets on A paid, the one on B lost
        Assert.Equal(40, await fixture.Store.BalanceAsync(Guild, Bob));
        Assert.Empty(await fixture.Store.BetsAsync(Guild, true));
    }

    private sealed class Fixture : IDisposable
    {
        public SqliteTestDatabase Database { get; private set; } = null!;
        private ServiceProvider application = null!;
        public MutableClock Clock { get; } = new();
        public FakeEsports Esports { get; } = new();
        public ISender Sender => application.GetRequiredService<ISender>();
        public ICoinStore Store => Database.Services.GetRequiredService<ICoinStore>();

        public static async Task<Fixture> CreateAsync()
        {
            var fixture = new Fixture { Database = await SqliteTestDatabase.CreateAsync() };
            fixture.application = new ServiceCollection().AddLogging()
                .AddSingleton(fixture.Store)
                .AddSingleton<IClock>(fixture.Clock)
                .AddSingleton<IEsportsTeamHistory>(fixture.Esports)
                .AddApplication().BuildServiceProvider();
            return fixture;
        }

        public void Dispose()
        {
            application?.Dispose();
            Database?.Dispose();
        }
    }

    private sealed class MutableClock : IClock
    {
        public DateTimeOffset UtcNow { get; private set; } = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
        public void Advance(TimeSpan by) => UtcNow += by;
    }

    private sealed class FakeEsports : IEsportsTeamHistory
    {
        public EsportsMatch? Result { get; set; }
        public IReadOnlyList<long> FollowedTeams(Esport game, GuildEsportsPreferences preferences) => [];
        public Task<EsportsTeamHistory> GetAsync(Esport game, long teamId, int count, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<EsportsBracket?> GetBracketAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken) => Task.FromResult<EsportsBracket?>(null);
        public Task<EsportsMatch?> GetMatchAsync(Esport game, long matchId, CancellationToken cancellationToken) => Task.FromResult(Result);
    }
}
