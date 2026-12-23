using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Activity;
using HappyMix.Application.Stats;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

/// <summary>Game time per day, the leaderboard's categories and the weekly titles.</summary>
public sealed class LeaderboardTests
{
    private const ulong Guild = 1, Anna = 10, Bob = 11, Bot = 99;
    // Sunday 13 December 2026, 23:30 UTC; the week started on Monday 7 December.
    private static readonly DateTimeOffset SundayNight = new(2026, 12, 13, 23, 30, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Saturday = new(2026, 12, 12, 18, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task GameTimeIsSplitOverDaysAndCountedFromADay()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var store = database.Services.GetRequiredService<ILeaderboardStore>();
        await store.AddGameTimeAsync(Anna, "Dota 2", new(2026, 12, 6, 23, 0, 0, TimeSpan.Zero), new(2026, 12, 7, 1, 0, 0, TimeSpan.Zero));
        await store.AddGameTimeAsync(Anna, "Phasmophobia", Saturday, Saturday.AddMinutes(30));
        await store.AddGameTimeAsync(Bob, "Dota 2", Saturday, Saturday); // nothing

        var all = Assert.Single(await store.GameTimeAsync([Anna, Bob], null));
        Assert.Equal((Anna, 9000L, "Dota 2"), (all.UserId, all.Seconds, all.TopGame));
        var week = Assert.Single(await store.GameTimeAsync([Anna], new DateOnly(2026, 12, 7)));
        Assert.Equal(5400, week.Seconds); // the hour after midnight and Saturday's half hour
        Assert.Equal("Dota 2", week.TopGame);
    }

    [Fact]
    public async Task LeadersAreRankedAndGetTheirWeeklyTitleOnce()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var services = database.Services;
        var activity = services.GetRequiredService<IActivityStore>();
        var stats = services.GetRequiredService<IGameStatsStore>();
        var store = services.GetRequiredService<ILeaderboardStore>();
        await activity.AddVoiceAsync(Guild, Anna, 5, Saturday, Saturday.AddHours(2));
        await activity.AddMutedAsync(Guild, Anna, 5, Saturday, Saturday.AddHours(1));
        await activity.AddVoiceAsync(Guild, Bob, 5, Saturday, Saturday.AddMinutes(90));
        await activity.AddVoiceAsync(Guild, Bot, 5, Saturday, Saturday.AddHours(5));
        for (int i = 0; i < 3; i++)
            await activity.AddMessageAsync(Guild, Anna, 6, Saturday.AddMinutes(i));
        await activity.AddMessageAsync(Guild, Bob, 6, Saturday);
        await store.AddGameTimeAsync(Anna, "Dota 2", Saturday, Saturday.AddHours(2));
        await store.AddGameTimeAsync(Bot, "dota 2", Saturday, Saturday.AddHours(9)); // not a member here
        await stats.SetSharingAsync(Anna, true, Saturday);
        await stats.SetSharingAsync(Bob, true, Saturday);
        await stats.SaveMatchesAsync(Enumerable.Range(0, 6).Select(i => new PlayerMatch(Anna, StatsGame.Dota2, "a" + i, Saturday.AddHours(-i), 1800,
            i < 4, null, null, 0, 0, 0)).Concat(Enumerable.Range(0, 3).Select(i => new PlayerMatch(Bob, StatsGame.Dota2, "b" + i, Saturday, 1800, true,
            null, null, 0, 0, 0))).ToArray());
        await stats.SaveCachedAsync(new CachedStats(Bob, StatsGame.Dota2, StatsStatus.Ok,
            JsonSerializer.Serialize(new DotaProfile(1, "Bob", null, null, 30, 10, []), GameStats.Json), Saturday));

        var clock = new Clock(SundayNight);
        var handlers = new LeaderboardHandlers(activity, store, stats, services.GetRequiredService<IGuildSettingsStore>(), clock, []);
        var board = (await handlers.Handle(new GetLeaderboardQuery(Guild, [Anna, Bob], "UTC"), default)).Value;
        Assert.Equal(new DateOnly(2026, 12, 7), board.WeekStart);
        Assert.Equal([Bob, Anna], board.Board(LeaderboardKind.Voice).Week.Select(entry => entry.UserId)); // 90 min against 60 with the mic on
        Assert.Equal(3, board.Board(LeaderboardKind.Messages).Week[0].Score);
        Assert.Equal("Dota 2", board.Board(LeaderboardKind.Games).AllTime[0].Detail);
        var dotaWeek = Assert.Single(board.Board(LeaderboardKind.DotaWinrate).Week); // Bob has only 3 matches this week
        Assert.Equal((Anna, 6), (dotaWeek.UserId, dotaWeek.Matches));
        Assert.Equal(Bob, Assert.Single(board.Board(LeaderboardKind.DotaWinrate).AllTime).UserId); // Anna has no card
        Assert.Equal([LeaderboardKind.Voice, LeaderboardKind.DotaWinrate], board.AllTimeLeads(Bob));
        var top = Assert.Single(board.TopGamesWeek);
        Assert.Equal(("Dota 2", 7200L, 1), (top.Game, top.Seconds, top.Players));

        var given = (await handlers.Handle(new AwardWeeklyTitlesCommand(Guild, [Anna, Bob], "UTC"), default)).Value;
        Assert.Equal(["Voice:11", "Messages:10", "Games:10", "DotaWinrate:10"], given.Select(title => $"{title.Kind}:{title.UserId}"));
        Assert.Equal("67/6", given[^1].Value);
        Assert.Empty((await handlers.Handle(new AwardWeeklyTitlesCommand(Guild, [Anna, Bob], "UTC"), default)).Value);
        Assert.Equal(3, (await store.TitlesAsync(Guild, Anna)).Count);

        clock.Now = SundayNight.AddHours(-2);
        Assert.Empty((await handlers.Handle(new AwardWeeklyTitlesCommand(Guild, [Anna, Bob], "UTC"), default)).Value);
    }

    [Theory]
    [InlineData(true, 250, 250)]
    [InlineData(true, 0, 0)]
    [InlineData(false, 250, 0)]
    public async Task AWeeklyTitlePaysCoinsOnceWhereTheyAreOn(bool enabled, int price, long paid)
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var services = database.Services;
        var activity = services.GetRequiredService<IActivityStore>();
        var coins = services.GetRequiredService<ICoinStore>();
        await activity.AddVoiceAsync(Guild, Anna, 5, Saturday, Saturday.AddHours(2));
        await coins.SaveSettingsAsync(new CoinSettings(Guild, enabled, WeeklyTitle: price));
        var handlers = new LeaderboardHandlers(activity, services.GetRequiredService<ILeaderboardStore>(), services.GetRequiredService<IGameStatsStore>(),
            services.GetRequiredService<IGuildSettingsStore>(), new Clock(SundayNight), [], coins: coins);

        var title = Assert.Single((await handlers.Handle(new AwardWeeklyTitlesCommand(Guild, [Anna, Bob], "UTC"), default)).Value);
        Assert.Equal((Anna, paid), (title.UserId, title.Coins));
        Assert.Empty((await handlers.Handle(new AwardWeeklyTitlesCommand(Guild, [Anna, Bob], "UTC"), default)).Value);

        Assert.Equal(paid, await coins.BalanceAsync(Guild, Anna));
        Assert.Equal(paid > 0 ? ["title:Voice:250"] : [],
            (await coins.HistoryAsync(Guild, Anna, null, 10)).Select(entry => $"{entry.Kind}:{entry.Note}:{entry.Amount}"));
        Assert.Equal(paid, (await coins.TotalsAsync(Guild, Saturday)).Sum(total => total.Earned)); // counts on the week's coin board
    }

    [Fact]
    public async Task RegularsCanBeTheOnlyOnesRankedAndComeFirst()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var services = database.Services;
        var activity = services.GetRequiredService<IActivityStore>();
        var membership = services.GetRequiredService<IMembershipStore>();
        await activity.AddVoiceAsync(Guild, Anna, 5, Saturday, Saturday.AddHours(2));
        await activity.AddVoiceAsync(Guild, Bob, 5, Saturday, Saturday.AddHours(1));
        var clock = new Clock(SundayNight);
        var memberships = new MembershipHandlers(membership, services.GetRequiredService<INewcomerStore>(), clock);
        Assert.True((await memberships.Handle(new SetRegularCommand(Guild, Bob, true, Anna), default)).Value);
        Assert.False((await memberships.Handle(new SetRegularCommand(Guild, Bob, true, Anna), default)).Value); // already one

        var handlers = new LeaderboardHandlers(activity, services.GetRequiredService<ILeaderboardStore>(), services.GetRequiredService<IGameStatsStore>(),
            services.GetRequiredService<IGuildSettingsStore>(), clock, [], null, [membership]);
        Assert.Equal([Anna, Bob], (await handlers.Handle(new GetLeaderboardQuery(Guild, [Anna, Bob], "UTC"), default)).Value
            .Board(LeaderboardKind.Voice).Week.Select(entry => entry.UserId));
        await memberships.Handle(new SaveMembershipSettingsCommand(Guild, LeaderboardRegularsOnly: true, RegularsFirst: true), default);
        var board = (await handlers.Handle(new GetLeaderboardQuery(Guild, [Anna, Bob], "UTC"), default)).Value;
        Assert.True(board.RegularsOnly);
        Assert.Equal([Bob], board.Board(LeaderboardKind.Voice).Week.Select(entry => entry.UserId));

        var now = (await memberships.Handle(new GetMembershipQuery(Guild), default)).Value;
        Assert.Equal((MemberTier.Regular, MemberTier.Member), (now.Tier(Bob), now.Tier(Anna)));
        Assert.Equal([Bob, Anna], now.Order(new[] { Anna, Bob }, id => id)); // regulars first, the rest keep their order
        Assert.True((await memberships.Handle(new SetRegularCommand(Guild, Bob, false, Anna), default)).Value);
        Assert.Empty((await memberships.Handle(new GetMembershipQuery(Guild), default)).Value.Regulars);
    }

    private sealed class Clock(DateTimeOffset now) : IClock
    {
        public DateTimeOffset Now { get; set; } = now;
        public DateTimeOffset UtcNow => Now;
    }
}
