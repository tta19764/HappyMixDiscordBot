using HappyMix.Application;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Coins;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Domain.Abstractions;
using HappyMix.Domain.Esports;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Coins;

public sealed class CoinTests
{
    private const ulong Guild = 1, Ann = 10, Bob = 11, Cat = 12, Dan = 13, Role = 500;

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
    public async Task AppealedPenaltiesAreDecidedByTheOtherAdministrators()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Store.SaveSettingsAsync(new CoinSettings(Guild, true, AppealDays: 3, AppealVoteHours: 6));
        await fixture.Store.AddAsync(Guild, Ann, 100, "activity", null, null, fixture.Clock.UtcNow, false);
        await fixture.Store.AddAsync(Guild, Bob, 30, "activity", null, null, fixture.Clock.UtcNow, false);
        long Penalty(ulong user, long amount, string reason)
        {
            fixture.Sender.Send(new PenalizeCommand(Guild, user, amount, reason, Bob)).GetAwaiter().GetResult();
            return fixture.Store.HistoryAsync(Guild, user, "penalty", 1).GetAwaiter().GetResult()[0].Id;
        }
        Task<HappyMix.Domain.Abstractions.Result<CoinAppeal>> Appeal(ulong user, long entry, params ulong[] admins) =>
            fixture.Sender.Send(new AppealPenaltyCommand(Guild, user, entry, admins, "Fair?", "Fair", "Wrong"));
        var polls = fixture.Database.Services.GetRequiredService<HappyMix.Application.Abstractions.Polls.IPollStore>();
        Task Vote(ulong admin, Guid poll, int answer) => polls.VoteAsync(poll, admin, [answer]);
        var notes = new ResolveAppealsCommand("Groundless appeal: {0}", "Wrong penalty: {0}");

        // Wrong: Ann gets the 50 back and Bob, who gave it, loses as much as he has (30).
        long spam = Penalty(Ann, 50, "Spam");
        Assert.Equal("Coins_AppealNotAllowed", (await Appeal(Bob, spam, Bob, Cat)).Error.Description); // not his penalty
        Assert.Equal("Coins_AppealNoAdmins", (await Appeal(Ann, spam, Ann, Bob)).Error.Description); // nobody else to decide
        var appeal = (await Appeal(Ann, spam, Bob, Cat, Dan)).Value;
        Assert.Equal("Coins_AppealTwice", (await Appeal(Ann, spam, Bob, Cat, Dan)).Error.Description);
        var poll = (await polls.GetAsync(Guild, appeal.PollId))!;
        Assert.Equal([Cat, Dan], poll.Audience.Order()); // neither Ann nor Bob votes
        await Vote(Cat, appeal.PollId, AppealRules.Wrong);
        Assert.Empty((await fixture.Sender.Send(notes)).Value); // Dan hasn't voted, and there's time left
        await Vote(Dan, appeal.PollId, AppealRules.Wrong);
        var result = Assert.Single((await fixture.Sender.Send(notes)).Value);
        Assert.Equal((AppealOutcome.Overturned, 0, 2, (ulong?)Bob, 30L), (result.Outcome, result.Fair, result.Wrong, result.Penalized, result.Taken));
        Assert.Equal((100L, 0L), (await fixture.Store.BalanceAsync(Guild, Ann), await fixture.Store.BalanceAsync(Guild, Bob)));
        Assert.Equal("Wrong penalty: Spam", (await fixture.Store.HistoryAsync(Guild, Bob, "penalty", 1))[0].Note);

        // Fair: when voting time is up, Ann loses the same amount again for the appeal.
        long late = Penalty(Ann, 20, "Late");
        appeal = (await Appeal(Ann, late, Bob, Cat, Dan)).Value;
        await Vote(Cat, appeal.PollId, AppealRules.Fair);
        fixture.Clock.Advance(TimeSpan.FromHours(6));
        result = Assert.Single((await fixture.Sender.Send(notes)).Value);
        Assert.Equal((AppealOutcome.Upheld, (ulong?)Ann, 20L), (result.Outcome, result.Penalized, result.Taken));
        Assert.Equal(60, await fixture.Store.BalanceAsync(Guild, Ann));
        Assert.Equal("Groundless appeal: Late", (await fixture.Store.HistoryAsync(Guild, Ann, "penalty", 1))[0].Note);
        Assert.Empty((await fixture.Sender.Send(notes)).Value); // decided once

        // Too late to appeal after the three days this server gives.
        long old = Penalty(Ann, 5, "Old");
        fixture.Clock.Advance(TimeSpan.FromDays(3) + TimeSpan.FromMinutes(1));
        Assert.Equal("Coins_AppealNotAllowed", (await Appeal(Ann, old, Bob, Cat)).Error.Description);
    }

    [Fact]
    public async Task ABetKeepsTheBookmakersCoefficient()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Store.SaveSettingsAsync(new CoinSettings(Guild, true, Odds: OddsFrom.Bookmakers, MaxBookmakerBet: 100));
        await fixture.Store.AddAsync(Guild, Ann, 500, "activity", null, null, fixture.Clock.UtcNow, false);
        var begin = fixture.Clock.UtcNow.AddHours(1);
        var match = new EsportsMatch(7, "Spirit vs Vitality", begin, "not_started", "Major", "Playoffs",
            [new EsportsOpponent(100, "Team Spirit"), new EsportsOpponent(200, "Vitality", "VIT")], [], [], null);
        Task<Result<long>> Bet(long team, long amount, decimal? pays) => fixture.Sender.Send(new PlaceBetCommand(Guild, Ann, match, team, amount, pays));

        // The other way round, a little later: still the same series.
        fixture.Odds.Lines.Add(new BookmakerLine("Team Vitality", "Spirit", begin.AddMinutes(30), 1.15m, 5.5m));
        Assert.Equal("Coins.OddsMoved", (await Bet(200, 60, null)).Error.Code);
        Assert.Equal("Coins.OddsMoved", (await Bet(200, 60, 1.2m)).Error.Code);
        Assert.True((await Bet(200, 60, 1.15m)).IsSuccess);
        Assert.Equal("Coins.TooMuch", (await Bet(100, 41, 5.5m)).Error.Code);
        Assert.True((await Bet(100, 40, 5.5m)).IsSuccess);
        fixture.Odds.Lines.Clear();
        Assert.True((await Bet(100, 200, null)).IsSuccess); // members' bets again, without that limit

        var bets = await fixture.Store.BetsOnAsync(Guild, (int)match.Game, match.Id);
        Assert.Equal([null, 1.15m, 5.5m], bets.Select(bet => bet.Pays));
        Assert.Equal([200L, 69L, 0L], bets.Select(bet => CoinRules.Payouts(bets, 200)[bet.Id])); // nobody else shares: that stake comes back
        Assert.Equal([200L, 0L, 220L], bets.Select(bet => CoinRules.Payouts(bets, 100)[bet.Id]));
        Assert.Equal([200L, 60L, 40L], bets.Select(bet => CoinRules.Payouts(bets, null)[bet.Id]));
        Assert.Equal(1.15m, CoinRules.Odds(bets, 200));
    }

    [Fact]
    public async Task EarlierBetsGetTheCoefficientThatAppearsBeforeTheStart()
    {
        using var fixture = await Fixture.CreateAsync();
        var settings = new CoinSettings(Guild, true, Odds: OddsFrom.Players, MaxBookmakerBet: 100);
        await fixture.Store.SaveSettingsAsync(settings);
        await fixture.Store.AddAsync(Guild, Ann, 500, "activity", null, null, fixture.Clock.UtcNow, false);
        var begin = fixture.Clock.UtcNow.AddHours(1);
        var match = new EsportsMatch(7, "NAVI Junior vs FURIA", begin, "not_started", "Major", "Playoffs",
            [new EsportsOpponent(100, "Natus Vincere Junior"), new EsportsOpponent(200, "FURIA")], [], [], null);
        fixture.Esports.Result = match;
        async Task<IReadOnlyList<CoinBet>> Price() => (await fixture.Sender.Send(new PriceBetsCommand())).Value;
        async Task Bet(long amount)
        {
            Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Ann, match, 100, amount))).IsSuccess);
            fixture.Clock.Advance(TimeSpan.FromMinutes(1));
        }

        await Bet(60);
        await Bet(50); // over the limit together with the first
        await Bet(40);
        Assert.Empty(await Price());
        fixture.Odds.Lines.Add(new BookmakerLine("NAVI Junior", "FURIA", begin, 1.85m, 1.9m));
        Assert.Empty(await Price()); // the server uses members' bets
        await fixture.Store.SaveSettingsAsync(settings with { Odds = OddsFrom.Bookmakers });
        fixture.Esports.Result = match with { Status = "running" };
        Assert.Empty(await Price()); // started early
        fixture.Esports.Result = match;
        Assert.Equal([60L, 40L], (await Price()).Select(bet => bet.Amount));

        fixture.Odds.Lines[0] = new BookmakerLine("NAVI Junior", "FURIA", begin, 3m, 1.3m);
        Assert.Empty(await Price()); // a coefficient once given stays
        var bets = await fixture.Store.BetsOnAsync(Guild, (int)match.Game, match.Id);
        Assert.Equal([1.85m, null, 1.85m], bets.Select(bet => bet.Pays));
        Assert.Equal([111L, 50L, 74L], bets.Select(bet => CoinRules.Payouts(bets, 100)[bet.Id]));

        await fixture.Store.SaveSettingsAsync(settings with { Odds = OddsFrom.Bookmakers, MaxBookmakerBet = 500 });
        fixture.Clock.Advance(TimeSpan.FromHours(2));
        Assert.Empty(await Price()); // too late
    }

    [Theory]
    [InlineData("Spirit", 0, true)]
    [InlineData("TEAM SPIRIT eSports", 0, true)]
    [InlineData("TS", 0, true)]
    [InlineData("Spirit Academy", 0, false)]
    [InlineData("Spirit", 7, false)]
    public void ASeriesIsFoundByNamesAndTime(string name, int hoursApart, bool found)
    {
        var begin = new DateTimeOffset(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
        var match = new EsportsMatch(7, "", begin, "not_started", "", "", [new EsportsOpponent(1, "Team Spirit", "TS"), new EsportsOpponent(2, "FURIA")], [], [], null);
        var pays = HappyMix.Application.Esports.BookmakerLines.Find([new BookmakerLine(name, "Furia Esports", begin.AddHours(hoursApart), 2m, 1.8m)], match);
        Assert.Equal(found ? 2m : null, pays?[1]);
    }

    [Theory]
    [InlineData("NAVI Junior", true)]
    [InlineData("Natus Vincere Junior", true)]
    [InlineData("Navi Jr.", true)]
    [InlineData("NAVI", false)]
    [InlineData("Natus Vincere", false)]
    public void ASecondTeamIsFoundUnderItsShortName(string name, bool found)
    {
        var begin = new DateTimeOffset(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
        var match = new EsportsMatch(7, "", begin, "not_started", "", "", [new EsportsOpponent(1, "Natus Vincere Junior", null), new EsportsOpponent(2, "FURIA")], [], [], null);
        Assert.Equal(found, HappyMix.Application.Esports.BookmakerLines.Find([new BookmakerLine(name, "FURIA", begin, 2m, 1.8m)], match) is not null);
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

    [Fact]
    public async Task PutOffSeriesWaitAndSeriesThatNeverFinishAreRefunded()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Store.SaveSettingsAsync(new CoinSettings(Guild, true));
        await fixture.Store.AddAsync(Guild, Ann, 100, "activity", null, null, fixture.Clock.UtcNow, false);
        var match = new EsportsMatch(7, "A vs B", fixture.Clock.UtcNow.AddHours(1), "not_started", "Major", "Playoffs",
            [new EsportsOpponent(100, "A"), new EsportsOpponent(200, "B")], [], [], null);
        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Ann, match, 100, 30))).IsSuccess);

        // Put off by a day: nothing is paid, and the bet shows the new start.
        fixture.Clock.Advance(TimeSpan.FromHours(2));
        var later = fixture.Clock.UtcNow.AddDays(1);
        fixture.Esports.Result = match with { BeginAt = later };
        Assert.Empty((await fixture.Sender.Send(new SettleBetsCommand())).Value);
        Assert.Equal(later.ToUnixTimeSeconds(), Assert.Single(await fixture.Store.BetsAsync(Guild, true)).BeginAt!.Value.ToUnixTimeSeconds());

        // Running for two days after the new start: still waits.
        fixture.Clock.Advance(TimeSpan.FromDays(3));
        fixture.Esports.Result = match with { BeginAt = later, Status = "running" };
        Assert.Empty((await fixture.Sender.Send(new SettleBetsCommand())).Value);

        // Never closed by the provider: refunded three days after the start.
        fixture.Clock.Advance(TimeSpan.FromDays(1) + TimeSpan.FromMinutes(5));
        var refunded = Assert.Single((await fixture.Sender.Send(new SettleBetsCommand())).Value);
        Assert.Equal(30, refunded.Payout);
        Assert.Equal(100, await fixture.Store.BalanceAsync(Guild, Ann));
        Assert.Empty(await fixture.Store.BetsAsync(Guild, true));
    }

    [Fact]
    public async Task SeriesThatCantBeSettledDontKeepNewerBetsWaiting()
    {
        using var fixture = await Fixture.CreateAsync();
        await fixture.Store.SaveSettingsAsync(new CoinSettings(Guild, true));
        await fixture.Store.AddAsync(Guild, Ann, 1000, "activity", null, null, fixture.Clock.UtcNow, false);
        EsportsMatch Series(long id, int hours) => new(id, $"Series {id}", fixture.Clock.UtcNow.AddHours(hours), "not_started", "Major", "Playoffs",
            [new EsportsOpponent(100, "A"), new EsportsOpponent(200, "B")], [], [], null);
        // Twelve older series the provider refuses, and a newer one that has finished.
        for (long id = 1; id <= 12; id++)
        {
            Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Ann, Series(id, 1), 100, 10))).IsSuccess);
            fixture.Esports.Refused.Add(id);
        }
        Assert.True((await fixture.Sender.Send(new PlaceBetCommand(Guild, Ann, Series(99, 2), 100, 50))).IsSuccess);
        fixture.Clock.Advance(TimeSpan.FromHours(5));
        fixture.Esports.Result = Series(99, 2) with { Status = "finished", WinnerId = 100 };

        var paid = new List<CoinBet>();
        for (int run = 0; run < 3 && paid.Count == 0; run++, fixture.Clock.Advance(TimeSpan.FromMinutes(5)))
            paid.AddRange((await fixture.Sender.Send(new SettleBetsCommand())).Value);
        Assert.Equal(99, Assert.Single(paid).MatchId);
        Assert.Equal(12, (await fixture.Store.BetsAsync(Guild, true)).Count);

        // Every due series gets its turn.
        int[] due = Enumerable.Range(0, 13).ToArray();
        var seen = Enumerable.Range(0, 13).SelectMany(step => CoinRules.InTurn(due, 10, fixture.Clock.UtcNow.AddMinutes(5 * step))).ToHashSet();
        Assert.Equal(13, seen.Count);
        Assert.Equal(due, CoinRules.InTurn(due, 20, fixture.Clock.UtcNow));
    }

    private sealed class Fixture : IDisposable
    {
        public SqliteTestDatabase Database { get; private set; } = null!;
        private ServiceProvider application = null!;
        public MutableClock Clock { get; } = new();
        public FakeEsports Esports { get; } = new();
        public FakeOdds Odds { get; } = new();
        public ISender Sender => application.GetRequiredService<ISender>();
        public ICoinStore Store => Database.Services.GetRequiredService<ICoinStore>();

        public static async Task<Fixture> CreateAsync()
        {
            var fixture = new Fixture { Database = await SqliteTestDatabase.CreateAsync() };
            fixture.application = new ServiceCollection().AddLogging()
                .AddSingleton(fixture.Store)
                .AddSingleton(fixture.Database.Services.GetRequiredService<HappyMix.Application.Abstractions.Polls.IPollStore>())
                .AddSingleton(fixture.Database.Services.GetRequiredService<IAccountLinkStore>())
                .AddSingleton<IClock>(fixture.Clock)
                .AddSingleton<IEsportsTeamHistory>(fixture.Esports)
                .AddSingleton<IBookmakerOdds>(fixture.Odds)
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

    private sealed class FakeOdds : IBookmakerOdds
    {
        public List<BookmakerLine> Lines { get; } = [];
        public bool Connected => true;
        public Task<IReadOnlyList<BookmakerLine>> LinesAsync(Esport game, CancellationToken cancellationToken = default) => Task.FromResult<IReadOnlyList<BookmakerLine>>(Lines);
    }

    private sealed class FakeEsports : IEsportsTeamHistory
    {
        public EsportsMatch? Result { get; set; }
        public IReadOnlyList<long> FollowedTeams(Esport game, GuildEsportsPreferences preferences) => [];
        public Task<EsportsTeamHistory> GetAsync(Esport game, long teamId, int count, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<EsportsBracket?> GetBracketAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken) => Task.FromResult<EsportsBracket?>(null);
        public Task<IReadOnlyList<(EsportsTournament Tournament, IReadOnlyList<long> Teams)>> GetTournamentsAsync(Esport game, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<IReadOnlyList<EsportsStanding>> GetStandingsAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken) => throw new NotSupportedException();
        /// <summary>Series ids the provider refuses, as PandaScore does with an error status.</summary>
        public HashSet<long> Refused { get; } = [];
        public Task<EsportsMatch?> GetMatchAsync(Esport game, long matchId, CancellationToken cancellationToken) =>
            Refused.Contains(matchId) ? throw new HttpRequestException("refused", null, System.Net.HttpStatusCode.Forbidden)
                : Task.FromResult(Result is { } result ? result with { Id = matchId } : null);
    }
}
