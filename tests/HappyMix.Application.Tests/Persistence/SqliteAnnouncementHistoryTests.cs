using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Application.Matches.SynchronizeMatches;
using HappyMix.Domain.Esports;
using HappyMix.Infrastructure;
using HappyMix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

public sealed class SqliteAnnouncementHistoryTests
{
    private static readonly DateOnly Day = new(2026, 11, 9);
    private static readonly DateTimeOffset Now = new(2026, 11, 9, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task FreshFileIsMigratedAndMigrationCanRunAgainWithoutLosingData()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        Assert.True(File.Exists(database.DatabasePath));
        var state = State(database.Services);
        state.MarkSchedulePublished(Day);
        await database.Services.InitializeDatabaseAsync();
        await using var context = await database.Services.GetRequiredService<IDbContextFactory<HappyMixDbContext>>().CreateDbContextAsync();
        Assert.Equal(["20261109000100_InitialAnnouncementHistory", "20261111000100_AddGuildSettings",
                "20261111000200_AddGuildPreferences", "20261112000100_AddGuildGroups", "20261113000100_AddAvailabilityWindows", "20261114000100_AddWeeklyAvailability",
                "20261115000100_AddGroupIdsAndGames", "20261116000100_AddAccountLinks", "20261118000100_AddAvailabilityRanges", "20261120000100_AddEvents", "20261121000100_AddGameNews", "20261122000100_AddSeriesParticipation", "20261123000100_AddNotificationRouteOptions", "20261124000100_AddSeriesDecline", "20261125000100_AddGroupTagsAndPolls", "20261126000100_AddDiscordVotesAndWatchlist", "20261127000100_AddNativePolls", "20261128000100_AddAppLogs", "20261129000100_AddGameNewsSources", "20261130000100_AddPlayerGames", "20261201000100_AddLiveActivity", "20261202000100_AddUserProfiles", "20261202000200_AddDoNotDisturb", "20261203000100_AddGameStats", "20261204000100_AddMatchRecaps", "20261205000100_AddWeeklyDigest", "20261205000200_AddGameFeatures", "20261206000100_AddMetaMinPickRate", "20261207000100_AddBuyVotes", "20261207000200_AddSteamTwinks", "20261208000100_AddMatchDetails", "20261209000100_AddStatsSucceeded", "20261210000100_AddUtilityClips", "20261211000100_AddUtilityPositionAreas", "20261212000100_AddUtilityPositionShapes", "20261213000100_AddActivity", "20261214000100_AddBirthdays", "20261215000100_AddActivityChannelVoice", "20261216000100_AddGroupImagesAndBirthdayAlerts", "20261217000100_AddActivityMuted", "20261218000100_AddPlayerMatchKind", "20261218000200_AddOutplayedClips", "20261218000300_AddBirthdayAlertTimes", "20261218000400_AddClipChecks", "20261218000500_AddNewcomers", "20261218000600_AddDashboardNotices", "20261218000700_AddLeaderboard", "20261218000800_AddPlayTimeline", "20261218000900_AddMembership", "20261219000100_AddVoiceLast", "20261219000200_AddCoins", "20261219000300_AddWatchNotify", "20261219000400_AddWatchDelivery", "20261219000500_ZeroNegativeCoins", "20261219000600_ManyBetsPerSeries", "20261219000700_AddCoinVotes", "20261219000800_AddPenaltyAppeals", "20261219000900_AddTemporaryInvites", "20261219001000_AddRiotAccounts", "20261219002000_AddLolAramChecks", "20261219003000_AddVoiceHabits", "20261220000100_AddSteamInventory", "20261222000100_AddItemCatalog", "20261223000100_AddSoundpad", "20261224000100_AddDashboardPreferences", "20261225000100_AddAvailabilityDates", "20261226000100_AddNotificationRouteKinds", "20261227000100_AddAppealTimes", "20261228000100_AddServerRules", "20261229000100_AddBotSettings", "20261230000100_AddGroupBackgrounds", "20261231000100_AddCardPictures", "20270101000100_AddLooks", "20270102000100_AddCoefficientsAndEarnedLooks", "20270103000100_AddItemPriceDays", "20270104000100_AddProfileStyles", "20270104000200_AddInventoryPieces", "20270104000300_AddWeeklyTitleCoins", "20270104000400_AddFloatPrices", "20270104000500_AddTradeTokens", "20270105000100_AddParcels", "20270106000100_AddCalendar", "20270107000100_AddRoles", "20270108000100_AddRoleSets", "20270109000100_AddServerBackgrounds", "20270110000100_AddParcelRoads", "20270111000100_AddPhoneSignIns", "20270112000100_AddPhonePushes", "20270113000100_AddPlaces", "20270114000100_AddStreaks", "20270115000100_AddPlaceLinks", "20270116000100_RemoveUtilityMapImages", "20270117000100_AddProfileShares", "20270118000100_AddCrew", "20270119000100_AddMods", "20270120000100_AddUtilityLineups", "20270121000100_AddLineupStarts", "20270122000100_AddFaceitMatches"],
            await context.Database.GetAppliedMigrationsAsync());
        Assert.False(context.Database.HasPendingModelChanges());
        Assert.True(state.WasSchedulePublished(Day));
    }

    [Fact]
    public async Task AllEventKindsPersistAcrossIndependentServiceProviders()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var state = State(database.Services);
        state.MarkSchedulePublished(Day);
        state.MarkStartingSoonPublished(Esport.CounterStrike2, 1);
        Assert.False(state.WasMatchStartedPublished(Esport.CounterStrike2, 1));
        state.MarkMatchStartedPublished(Esport.CounterStrike2, 1);
        state.MarkMapResultPublished(Esport.CounterStrike2, 1);
        state.MarkMatchResultPublished(Esport.CounterStrike2, 1);
        database.Services.Dispose();

        var restarted = await database.OpenAsync();
        var restored = State(restarted);
        Assert.True(restored.WasSchedulePublished(Day));
        Assert.True(restored.WasStartingSoonPublished(Esport.CounterStrike2, 1));
        Assert.True(restored.WasMatchStartedPublished(Esport.CounterStrike2, 1));
        Assert.False(restored.WasMatchStartedPublished(Esport.Dota2, 1));
        Assert.True(restored.WasMapResultPublished(Esport.CounterStrike2, 1));
        Assert.True(restored.WasMatchResultPublished(Esport.CounterStrike2, 1));
        Assert.False(restored.WasSchedulePublished(Day.AddDays(1)));
        Assert.False(restored.WasMatchResultPublished(Esport.CounterStrike2, 2));
        Assert.False(restored.WasStartingSoonPublished(Esport.Dota2, 1));
        Assert.False(restored.WasMapResultPublished(Esport.Dota2, 1));
        Assert.False(restored.WasMatchResultPublished(Esport.Dota2, 1));
    }

    [Fact]
    public async Task ChannelsUseIndependentHistoryAndBootstrapPolicies()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var first = State(database.Services);
        first.MarkSchedulePublished(Day);
        first.Initialize([Finished()]);
        var second = State(await database.OpenAsync(channel: "456"));
        Assert.False(second.WasSchedulePublished(Day));
        Assert.False(second.WasMatchResultPublished(Esport.CounterStrike2, 2));
        second.Initialize([Finished()]);
        Assert.True(second.WasMatchResultPublished(Esport.CounterStrike2, 2));
    }

    [Fact]
    public async Task DuplicateAndConcurrentMarkerWritesAreIdempotent()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var state = State(database.Services);
        await Task.WhenAll(Enumerable.Range(0, 12).Select(_ => Task.Run(() =>
            state.MarkMatchResultPublished(Esport.Dota2, 10))));
        await using var context = await database.Services.GetRequiredService<IDbContextFactory<HappyMixDbContext>>().CreateDbContextAsync();
        Assert.Equal(1, await context.Announcements.CountAsync());
        Assert.True(state.WasMatchResultPublished(Esport.Dota2, 10));
    }

    [Fact]
    public async Task HandlerDoesNotReplaySuccessfulPublicationsAfterRestartButNewResultsStillPublish()
    {
        using var database = await SqliteTestDatabase.CreateAsync(replay: true);
        var snapshots = new[] { Upcoming(), Upcoming() with { Game = Esport.Dota2 },
            Finished(), Finished() with { Game = Esport.Dota2 } };
        var publisher = new Publisher();
        await Run(database.Services, publisher, snapshots);
        Assert.Equal((1, 2, 2, 2), publisher.Counts);
        database.Services.Dispose();
        var restarted = await database.OpenAsync(replay: true);
        await Run(restarted, publisher, snapshots);
        Assert.Equal((1, 2, 2, 2), publisher.Counts);
        await Run(restarted, publisher, [.. snapshots, Finished() with
            { Id = 3, Games = [new EsportsGame(11, 1, "finished", true, 3216)] }]);
        Assert.Equal((1, 2, 3, 3), publisher.Counts);
    }

    [Fact]
    public async Task DefaultFirstRunSeedsOldResultsButStillPublishesScheduleAndUpcomingReminder()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var publisher = new Publisher();
        var running = Finished() with { Id = 3, Status = "running" };
        await Run(database.Services, publisher, [Upcoming(), Finished(), running]);
        Assert.Equal((1, 1, 0, 0), publisher.Counts);
        var restarted = await database.OpenAsync();
        // The running series finishes after bootstrap: publish its result, not its old map.
        await Run(restarted, publisher, [Finished(), running with { Status = "finished" }]);
        Assert.Equal((1, 1, 0, 1), publisher.Counts);
    }

    [Fact]
    public async Task BootstrapIsRecordedEvenForEmptySnapshotAndDoesNotSeedFutureResults()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var publisher = new Publisher();
        await Run(database.Services, publisher, []);
        var restarted = await database.OpenAsync();
        await Run(restarted, publisher, [Finished()]);
        Assert.Equal((1, 0, 1, 1), publisher.Counts);
    }

    [Fact]
    public async Task FailedSendIsRetriedAfterRestartWithoutRepeatingSuccessfulMessages()
    {
        using var database = await SqliteTestDatabase.CreateAsync(replay: true);
        var publisher = new Publisher { FailNextResult = true };
        await Assert.ThrowsAsync<HttpRequestException>(() => Run(database.Services, publisher, [Finished()]));
        Assert.False(State(database.Services).WasMatchResultPublished(Esport.CounterStrike2, 2));
        database.Services.Dispose();
        var restarted = await database.OpenAsync(replay: true);
        await Run(restarted, publisher, [Finished()]);
        Assert.Equal((1, 0, 1, 1), publisher.Counts);
    }

    [Fact]
    public async Task InvalidStoragePathFailsInitializationInsteadOfFallingBackToMemory()
    {
        using var database = await SqliteTestDatabase.CreateAsync();
        var file = Path.Combine(Path.GetDirectoryName(database.DatabasePath)!, "not-a-directory");
        await File.WriteAllTextAsync(file, "occupied");
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            { ["Storage:DatabasePath"] = Path.Combine(file, "history.db") }).Build();
        var services = new ServiceCollection();
        services.AddInfrastructure(configuration);
        using var provider = services.BuildServiceProvider();
        await Assert.ThrowsAnyAsync<IOException>(() => provider.InitializeDatabaseAsync());
    }

    private static IMatchAnnouncementState State(ServiceProvider provider) =>
        provider.GetRequiredService<IMatchAnnouncementState>();

    private static async Task Run(ServiceProvider provider, Publisher publisher, IReadOnlyCollection<EsportsMatch> matches)
    {
        var handler = new SynchronizeMatchesCommandHandler(new Clock(), new Feed(matches), publisher, State(provider));
        await handler.Handle(new SynchronizeMatchesCommand(), CancellationToken.None);
    }

    private static EsportsMatch Upcoming() => new(1, "NAVI vs Other", Now.AddMinutes(20), "not_started",
        "League", "Tournament", [new EsportsOpponent(3216, "NAVI")], [], [], null);

    private static EsportsMatch Finished() => Upcoming() with { Id = 2, BeginAt = Now.AddHours(-2),
        Status = "finished", WinnerId = 3216, Games = [new EsportsGame(10, 1, "finished", true, 3216)] };

    private sealed class Clock : IClock { public DateTimeOffset UtcNow => Now; }
    private sealed class Feed(IReadOnlyCollection<EsportsMatch> matches) : IPandaScoreClient
    {
        public Task<EsportsMatchDay> GetMatchesForDayAsync(DateTimeOffset referenceTime, CancellationToken cancellationToken) =>
            Task.FromResult(new EsportsMatchDay(Day, matches));
    }

    private sealed class Publisher : IMatchAnnouncementPublisher
    {
        private int _schedules, _starts, _maps, _results;
        public bool FailNextResult { get; set; }
        public (int Schedules, int Starts, int Maps, int Results) Counts => (_schedules, _starts, _maps, _results);
        public Task PublishDailyScheduleAsync(DateOnly matchDate, IReadOnlyCollection<EsportsMatch> matches, CancellationToken cancellationToken)
        { _schedules++; return Task.CompletedTask; }
        public Task PublishMatchStartedAsync(EsportsMatch match, CancellationToken cancellationToken) => Task.CompletedTask;

        public Task PublishStartingSoonAsync(EsportsMatch match, CancellationToken cancellationToken)
        { _starts++; return Task.CompletedTask; }
        public Task PublishMapResultAsync(EsportsMatch match, EsportsGame game, CancellationToken cancellationToken)
        { _maps++; return Task.CompletedTask; }
        public Task PublishMatchResultAsync(EsportsMatch match, CancellationToken cancellationToken)
        {
            if (FailNextResult) { FailNextResult = false; throw new HttpRequestException("Simulated failed send"); }
            _results++; return Task.CompletedTask;
        }
    }
}
