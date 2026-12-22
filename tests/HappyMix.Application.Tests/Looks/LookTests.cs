using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Looks;
using HappyMix.Application.Activity;
using HappyMix.Application.Looks;
using HappyMix.Application.Tests.Persistence;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Looks;

public sealed class LookTests : IDisposable
{
    private const ulong Guild = 1, OtherGuild = 2, Ann = 10, Admin = 11;

    private sealed class MutableClock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 10, 12, 0, 0, TimeSpan.Zero);
    }

    private readonly MutableClock _clock = new();
    private SqliteTestDatabase _database = null!;
    private ICoinStore _coins = null!;
    private ILookStore _looks = null!;
    private LookHandlers _handlers = null!;

    private async Task StartAsync(long coins = 100)
    {
        _database = await SqliteTestDatabase.CreateAsync();
        _coins = _database.Services.GetRequiredService<ICoinStore>();
        _looks = _database.Services.GetRequiredService<ILookStore>();
        _handlers = new LookHandlers(_looks, _coins, _clock,
            _database.Services.GetRequiredService<IActivityStore>(), _database.Services.GetRequiredService<ILeaderboardStore>());
        foreach (ulong guild in new[] { Guild, OtherGuild })
        {
            await _coins.SaveSettingsAsync(new CoinSettings(guild, true));
            await _coins.AddAsync(guild, Ann, coins, "activity", null, null, _clock.UtcNow, false);
        }
    }

    public void Dispose() => _database?.Dispose();

    private async Task<string?> RentAsync(string look, ulong user = Ann, bool admin = false, ulong guild = Guild)
    {
        var result = await _handlers.Handle(new RentLookCommand(guild, user, admin, look), default);
        return result.IsSuccess ? null : result.Error.Code;
    }

    private async Task<string[]> ChargeAsync(bool admin = true) =>
        (await _handlers.Handle(new ChargeLooksCommand((_, user) => admin && user == Admin), default)).Value.Select(look => look.LookId).ToArray();

    private async Task<string[]> WornAsync(ulong user = Ann, ulong guild = Guild) =>
        (await _handlers.Handle(new GetWornLooksQuery(guild), default)).Value.GetValueOrDefault(user)?.Select(look => look.Id).ToArray() ?? [];

    [Fact]
    public async Task AWeekIsPaidThenRenewedUntilTheCoinsRunOut()
    {
        await StartAsync();
        Assert.Null(await RentAsync("badge-star"));
        Assert.Equal("Looks.Already", await RentAsync("badge-star"));
        Assert.Equal(60, await _coins.BalanceAsync(Guild, Ann));
        Assert.Equal(("look", "badge-star"), ((await _coins.HistoryAsync(Guild, Ann, null, 1))[0].Kind, (await _coins.HistoryAsync(Guild, Ann, null, 1))[0].Note));
        _clock.UtcNow += TimeSpan.FromDays(6);
        Assert.Empty(await ChargeAsync());
        _clock.UtcNow += TimeSpan.FromDays(1);
        Assert.Empty(await ChargeAsync());
        Assert.Equal(20, await _coins.BalanceAsync(Guild, Ann));
        _clock.UtcNow += TimeSpan.FromDays(7);
        Assert.Equal(["badge-star"], await ChargeAsync());
        Assert.Equal(20, await _coins.BalanceAsync(Guild, Ann));
        Assert.Empty(await WornAsync());
    }

    private async Task<string[]> AwardAsync(params ulong[] members) =>
        (await _handlers.Handle(new AwardLooksCommand(Guild, members), default)).Value.Select(look => $"{look.UserId} {look.LookId}").ToArray();

    [Fact]
    public async Task ReachingAGoalEarnsALookForGood()
    {
        await StartAsync(9_999);
        Assert.Equal("Looks.NotThere", await RentAsync("effect-coins"));
        Assert.Equal("Looks.NotThere", await RentAsync("effect-coins", Admin, admin: true));
        var offer = (await _handlers.Handle(new GetLooksQuery(Guild, Ann, false), default)).Value.Offers.Single(offer => offer.Look.Id == "effect-coins");
        Assert.Equal((new LookProgress(LookFeat.CoinsEarned, 9_999, 10_000), (LookRental?)null), (offer.Earned, offer.Mine));
        Assert.Empty(await AwardAsync(Ann, Admin));

        await _coins.AddAsync(Guild, Ann, 1, "activity", null, null, _clock.UtcNow, false);
        Assert.Equal([$"{Ann} effect-coins"], await AwardAsync(Ann, Admin));
        Assert.Empty(await AwardAsync(Ann, Admin)); // only once
        Assert.Equal(10_000, await _coins.BalanceAsync(Guild, Ann));

        // It isn't put on by itself, and it never ends or costs anything.
        var mine = (await _looks.ListAsync(Guild)).Single();
        Assert.Equal((null, false, 0, null), (mine.PaidUntil, mine.Worn, mine.Price, mine.GivenBy));
        Assert.Empty(await WornAsync());
        Assert.True((await _handlers.Handle(new ChangeLookCommand(Guild, Ann, mine.Id, false, true), default)).IsSuccess);
        _clock.UtcNow += TimeSpan.FromDays(400);
        Assert.Empty(await ChargeAsync());
        Assert.Equal(["effect-coins"], await WornAsync());
    }

    [Fact]
    public async Task TitlesEarnLooksAndAServerSetsItsOwnGoals()
    {
        await StartAsync(50);
        await _database.Services.GetRequiredService<ILeaderboardStore>().AwardAsync(
            new MemberTitle(Guild, Ann, nameof(LeaderboardKind.Voice), new DateOnly(2026, 11, 30), "10 h", _clock.UtcNow));
        await _looks.SetPriceAsync(Guild, new LookPrice("effect-coins", null, false, 50));
        await _looks.SetPriceAsync(Guild, new LookPrice("badge-mic", null, true));
        Assert.Equal([$"{Ann} effect-coins"], await AwardAsync(Ann)); // the badge is turned off
        await _looks.SetPriceAsync(Guild, new LookPrice("badge-mic", null, false));
        Assert.Equal([$"{Ann} badge-mic"], await AwardAsync(Ann));
    }

    [Fact]
    public async Task TooFewCoinsRentNothing()
    {
        await StartAsync(119);
        Assert.Equal("Looks.TooPoor", await RentAsync("frame-fire"));
        Assert.Empty(await _looks.ListAsync(Guild));
        Assert.Equal(119, await _coins.BalanceAsync(Guild, Ann));
    }

    [Fact]
    public async Task OneOfAKindIsWornAndWithoutRenewingItLastsTheWeek()
    {
        await StartAsync(300);
        await RentAsync("badge-star");
        await RentAsync("name-ocean");
        await RentAsync("badge-moon");
        Assert.Equal(["name-ocean", "badge-moon"], await WornAsync());
        var star = (await _looks.ListAsync(Guild)).Single(look => look.LookId == "badge-star");
        // Someone else can't change it.
        Assert.True((await _handlers.Handle(new ChangeLookCommand(Guild, Admin, star.Id, false, true), default)).IsFailure);
        Assert.True((await _handlers.Handle(new ChangeLookCommand(Guild, Ann, star.Id, false, true), default)).IsSuccess);
        Assert.Equal(["badge-star", "name-ocean"], await WornAsync());
        _clock.UtcNow += TimeSpan.FromDays(7);
        Assert.Equal(["badge-star"], await ChargeAsync());
        Assert.Equal(["name-ocean"], await WornAsync()); // taking one off doesn't put on the other
    }

    [Fact]
    public async Task AdministratorsDoNotPayUntilTheyHaveTo()
    {
        await StartAsync();
        await _coins.AddAsync(Guild, Admin, 500, "activity", null, null, _clock.UtcNow, false);
        Assert.Null(await RentAsync("frame-fire", Admin, true));
        _clock.UtcNow += TimeSpan.FromDays(7);
        Assert.Empty(await ChargeAsync());
        Assert.Equal(500, await _coins.BalanceAsync(Guild, Admin));
        // What was free ends rather than starting to cost.
        await _looks.SaveSettingsAsync(new LookSettings(Guild, AdminsFree: false));
        _clock.UtcNow += TimeSpan.FromDays(7);
        Assert.Equal(["frame-fire"], await ChargeAsync());
        Assert.Equal(500, await _coins.BalanceAsync(Guild, Admin));
        Assert.Null(await RentAsync("frame-fire", Admin, true));
        Assert.Equal(380, await _coins.BalanceAsync(Guild, Admin));
    }

    [Fact]
    public async Task AHiddenLookStaysUntilItsWeekEndsAndAPriceOfItsOwnCounts()
    {
        await StartAsync();
        await _looks.SetPriceAsync(Guild, new LookPrice("badge-star", 7, false));
        await RentAsync("badge-star");
        Assert.Equal(93, await _coins.BalanceAsync(Guild, Ann));
        await _looks.SetPriceAsync(Guild, new LookPrice("badge-star", 7, true));
        Assert.Equal("Looks.NotThere", await RentAsync("badge-star", Admin));
        Assert.Contains((await _handlers.Handle(new GetLooksQuery(Guild, Ann, false), default)).Value.Offers, offer => offer.Look.Id == "badge-star");
        Assert.DoesNotContain((await _handlers.Handle(new GetLooksQuery(Guild, Admin, false), default)).Value.Offers, offer => offer.Look.Id == "badge-star");
        Assert.Equal(["badge-star"], await WornAsync());
        _clock.UtcNow += TimeSpan.FromDays(7);
        Assert.Equal(["badge-star"], await ChargeAsync());
        Assert.Equal(93, await _coins.BalanceAsync(Guild, Ann));
    }

    [Fact]
    public async Task ServersAreApartAndTurningLooksOffHidesThem()
    {
        await StartAsync();
        await RentAsync("badge-star");
        Assert.Equal(100, await _coins.BalanceAsync(OtherGuild, Ann));
        Assert.Empty(await WornAsync(guild: OtherGuild));
        await _looks.SaveSettingsAsync(new LookSettings(Guild, false));
        Assert.Empty(await WornAsync());
        Assert.Equal("Looks.Off", await RentAsync("badge-moon"));
        Assert.Null(await RentAsync("badge-moon", guild: OtherGuild));
    }

    [Fact]
    public async Task APresentCostsNothingAndCanBeTakenBack()
    {
        await StartAsync();
        Assert.True((await _handlers.Handle(new GiveLookCommand(Guild, Ann, "effect-snow", null, Admin), default)).IsSuccess);
        Assert.True((await _handlers.Handle(new GiveLookCommand(Guild, Ann, "effect-snow", 7, Admin), default)).IsFailure);
        await _handlers.Handle(new GiveLookCommand(Guild, Ann, "badge-gem", 7, Admin), default);
        var gem = (await _looks.ListAsync(Guild)).Single(look => look.LookId == "badge-gem");
        await _handlers.Handle(new ChangeLookCommand(Guild, Ann, gem.Id, true, true), default); // can't be made to renew
        _clock.UtcNow += TimeSpan.FromDays(400);
        Assert.Equal(["badge-gem"], await ChargeAsync());
        Assert.Equal(["effect-snow"], await WornAsync());
        Assert.Equal(100, await _coins.BalanceAsync(Guild, Ann));
        await _handlers.Handle(new TakeLookBackCommand(Guild, (await _looks.ListAsync(Guild)).Single().Id), default);
        Assert.Empty(await WornAsync());
    }
}
