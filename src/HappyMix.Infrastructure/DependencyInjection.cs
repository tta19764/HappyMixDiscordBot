using Microsoft.Extensions.DependencyInjection.Extensions;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Infrastructure.Persistence;
using HappyMix.Infrastructure.PandaScore;
using HappyMix.Infrastructure.Time;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HappyMix.Infrastructure;

/// <summary>
/// Provides dependency-injection registrations for infrastructure implementations.
/// </summary>
public static class DependencyInjection
{
    /// <summary>
    /// Registers implementations of the external-service abstractions defined by the Application layer.
    /// </summary>
    /// <param name="services">The service collection to update.</param>
    /// <param name="configuration">The configuration containing PandaScore connection settings.</param>
    /// <returns>The same service collection so registrations can be chained.</returns>
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        // A single stateless clock is sufficient for the lifetime of the process.
        services.AddSingleton<IClock, SystemClock>();
        services.AddSingleton(provider => new GameNewsStore(provider.GetRequiredService<IDbContextFactory<HappyMixDbContext>>()));
        services.AddSingleton<HappyMix.Application.Abstractions.News.IGameNewsStore>(provider => provider.GetRequiredService<GameNewsStore>());
        services.AddSingleton(provider => new NotificationRouteStore(provider.GetRequiredService<IDbContextFactory<HappyMixDbContext>>()));
        // Account links, groups and server settings are read on almost every request: they go through a per-server
        // cache that every write of these stores clears (see Caching/GuildCache.cs).
        services.AddHybridCache();
        services.AddSingleton<HappyMix.Infrastructure.Caching.GuildCache>();
        services.AddSingleton<SqliteGuildSettingsStore>();
        services.AddSingleton<SqliteGuildGroupStore>();
        services.AddSingleton<SqliteAccountLinkStore>();
        services.AddSingleton<IGuildSettingsStore>(provider => new HappyMix.Infrastructure.Caching.CachedGuildSettingsStore(
            provider.GetRequiredService<SqliteGuildSettingsStore>(), provider.GetRequiredService<HappyMix.Infrastructure.Caching.GuildCache>()));
        services.AddSingleton<IGuildGroupStore>(provider => new HappyMix.Infrastructure.Caching.CachedGuildGroupStore(
            provider.GetRequiredService<SqliteGuildGroupStore>(), provider.GetRequiredService<HappyMix.Infrastructure.Caching.GuildCache>()));
        services.AddSingleton<IAvailabilityStore, SqliteAvailabilityStore>();
        services.AddSingleton<IAccountLinkStore>(provider => new HappyMix.Infrastructure.Caching.CachedAccountLinkStore(
            provider.GetRequiredService<SqliteAccountLinkStore>(), provider.GetRequiredService<HappyMix.Infrastructure.Caching.GuildCache>()));
        services.AddSingleton<HappyMix.Application.Abstractions.Polls.IPollStore, SqlitePollStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Watch.IWatchStore, SqliteWatchStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Logs.ILogStore, SqliteLogStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Players.IPlayerGameStore, SqlitePlayerGameStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Live.ILiveStore, SqliteLiveStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Profiles.IUserProfileStore, SqliteUserProfileStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Profiles.IPhoneSignInStore, SqlitePhoneSignInStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Notifications.IPhonePushStore, SqlitePhonePushStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Quiet.IQuietStore, SqliteQuietStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Utility.IUtilityStore, SqliteUtilityStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Activity.IActivityStore, SqliteActivityStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Activity.INewcomerStore, SqliteNewcomerStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Activity.IVoiceHabitStore, SqliteVoiceHabitStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Inventory.IInventoryStore, SqliteInventoryStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Parcels.IParcelStore, SqliteParcelStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Calendar.ICalendarStore, SqliteCalendarStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Roles.IRoleStore, SqliteRoleStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Places.IPlaceStore, SqlitePlaceStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Streaks.IStreakStore, SqliteStreakStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Barotrauma.ICrewStore, SqliteCrewStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Barotrauma.IModStore, SqliteModStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Barotrauma.IWorkshop, HappyMix.Infrastructure.Steam.SteamWorkshop>();
        services.AddSingleton<HappyMix.Application.Abstractions.Places.IPlaceFinder, HappyMix.Infrastructure.Places.PlaceFinder>();
        services.AddHttpClient(HappyMix.Infrastructure.Places.PlaceFinder.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0 (+https://github.com/tta19764/HappyMixDiscordBot)");
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddHttpClient(HappyMix.Infrastructure.Parcels.NovaPoshtaClient.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(20));
        services.AddSingleton<HappyMix.Application.Abstractions.Parcels.IParcelTracker, HappyMix.Infrastructure.Parcels.NovaPoshtaClient>();
        services.AddSingleton<HappyMix.Application.Abstractions.Notifications.IDashboardNoticeStore, SqliteDashboardNoticeStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Dashboard.IDashboardPreferenceStore, SqliteDashboardPreferenceStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Activity.ILeaderboardStore, SqliteLeaderboardStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Live.IPlayTimelineStore, SqlitePlayTimelineStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Activity.IMembershipStore, SqliteMembershipStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Guilds.IServerRulesStore, SqliteServerRulesStore>();
        // Added last, so what the owner saves on the dashboard wins over files and environment variables.
        var saved = new SavedConfiguration();
        (configuration as IConfigurationBuilder)?.Add(saved);
        services.AddSingleton(provider => new SqliteBotConfiguration(saved, configuration, provider.GetRequiredService<IDbContextFactory<HappyMixDbContext>>()));
        services.AddSingleton<HappyMix.Application.Abstractions.Settings.IBotConfiguration>(provider => provider.GetRequiredService<SqliteBotConfiguration>());
        services.AddSingleton<HappyMix.Application.Abstractions.Coins.ICoinStore, SqliteCoinStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Looks.ILookStore, SqliteLookStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Soundpad.ISoundpadStore, SqliteSoundpadStore>();
        Microsoft.Extensions.DependencyInjection.Extensions.ServiceCollectionDescriptorExtensions.TryAddSingleton<HappyMix.Application.Abstractions.Soundpad.ISoundCodec, HappyMix.Infrastructure.Media.FfmpegSoundCodec>(services);
        services.AddSingleton<HappyMix.Application.Abstractions.Profiles.IBirthdayStore, SqliteBirthdayStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Groups.IGroupImageStore, SqliteGroupImageStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Dashboard.ICardPictureStore, SqliteCardPictureStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Dashboard.IProfileShareStore, SqliteProfileShareStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Dashboard.IServerBackgroundStore, SqliteServerBackgroundStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Clips.IClipStore, SqliteClipStore>();
        services.AddSingleton<HappyMix.Application.Abstractions.Clips.IOutplayedMedia, HappyMix.Infrastructure.Clips.OutplayedMediaReader>();
        services.AddSingleton<HappyMix.Application.Abstractions.Clips.IGameArtLookup, HappyMix.Infrastructure.Clips.SteamGameArtLookup>();
        services.AddHttpClient(HappyMix.Infrastructure.Clips.SteamGameArtLookup.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(10));
        services.AddSingleton<HappyMix.Infrastructure.Clips.DiscordGameIcons>();
        services.AddHttpClient(HappyMix.Infrastructure.Clips.DiscordGameIcons.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(90));
        services.AddHttpClient(HappyMix.Infrastructure.Clips.OutplayedMediaReader.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0 (+https://github.com/tta19764/HappyMixDiscordBot)");
        });
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IGameStatsStore, SqliteGameStatsStore>();
        services.AddHttpClient(HappyMix.Infrastructure.Stats.GameStatsDirectory.OpenDotaClient, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(HappyMix.Infrastructure.Stats.GameStatsDirectory.OpenDotaSeconds);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0");
        });
        services.AddHttpClient(HappyMix.Infrastructure.Stats.GameStatsDirectory.FaceitClient, client => client.Timeout = TimeSpan.FromSeconds(10));
        services.AddSingleton<HappyMix.Infrastructure.Stats.GameStatsDirectory>();
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IGameStatsDirectory>(provider =>
            provider.GetRequiredService<HappyMix.Infrastructure.Stats.GameStatsDirectory>());
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IDotaMetaSource>(provider =>
            provider.GetRequiredService<HappyMix.Infrastructure.Stats.GameStatsDirectory>());
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IHeroMetaSource>(provider =>
            provider.GetRequiredService<HappyMix.Infrastructure.Stats.GameStatsDirectory>());
        // STRATZ asks API clients to identify as STRATZ_API.
        services.AddHttpClient(HappyMix.Infrastructure.Stats.GameStatsDirectory.StratzClient, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(15);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("STRATZ_API");
        });
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IGameFeatureStore, SqliteGameFeatureStore>();
        services.AddHttpClient(HappyMix.Infrastructure.Hearthstone.HearthstoneJson.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromMinutes(2);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("discord-bot/1.0");
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AutomaticDecompression = System.Net.DecompressionMethods.All });
        services.AddSingleton<HappyMix.Application.Hearthstone.IBattlegroundsSource, HappyMix.Infrastructure.Hearthstone.HearthstoneJson>();
        services.AddSingleton<HappyMix.Application.Hearthstone.IBattlegroundsPictures, HappyMix.Infrastructure.Hearthstone.BattlegroundsPictures>();
        services.AddSingleton<HappyMix.Application.Abstractions.Players.IRiotAccountStore, SqliteRiotAccountStore>();
        services.AddHttpClient(HappyMix.Infrastructure.Stats.RiotDirectory.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0");
        });
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IRiotDirectory, HappyMix.Infrastructure.Stats.RiotDirectory>();
        services.AddHttpClient(HappyMix.Infrastructure.Steam.SteamDirectory.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0");
        });
        services.AddSingleton<HappyMix.Application.Abstractions.Players.ISteamDirectory, HappyMix.Infrastructure.Steam.SteamDirectory>();
        services.AddHttpClient(HappyMix.Infrastructure.Steam.SteamMarket.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(20);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0");
        });
        services.AddSingleton<HappyMix.Application.Abstractions.Inventory.ISteamMarket, HappyMix.Infrastructure.Steam.SteamMarket>();
        services.AddHttpClient(HappyMix.Infrastructure.Steam.CsFloatPrices.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(20);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0");
        });
        services.AddSingleton<HappyMix.Application.Abstractions.Inventory.ICsFloatPrices, HappyMix.Infrastructure.Steam.CsFloatPrices>();
        services.AddOptions<HappyMix.Infrastructure.Steam.CsFloatOptions>().Bind(configuration.GetSection(HappyMix.Infrastructure.Steam.CsFloatOptions.SectionName));
        services.AddOptions<HappyMix.Infrastructure.Steam.SteamAnalystOptions>().Bind(configuration.GetSection(HappyMix.Infrastructure.Steam.SteamAnalystOptions.SectionName));
        services.AddSingleton<HappyMix.Application.Abstractions.Inventory.ISkinViewer, HappyMix.Infrastructure.Steam.SteamAnalystViewer>();
        services.AddSingleton<HappyMix.Application.Abstractions.Inventory.ICsFloatListings, HappyMix.Infrastructure.Steam.CsFloatListings>();
        services.AddHttpClient(HappyMix.Infrastructure.Steam.NbuExchangeRates.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(10));
        services.AddSingleton<HappyMix.Application.Abstractions.Inventory.IExchangeRateSource, HappyMix.Infrastructure.Steam.NbuExchangeRates>();
        services.AddHttpClient(HappyMix.Infrastructure.Media.MediaCatalog.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(6);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0");
        });
        services.AddSingleton<HappyMix.Application.Abstractions.Media.IMediaCatalog, HappyMix.Infrastructure.Media.MediaCatalog>();
        services.AddSingleton<HappyMix.Application.Abstractions.Media.IAnimeSeasons, HappyMix.Infrastructure.Media.AniListSeasons>();
        services.AddHttpClient(HappyMix.Infrastructure.Media.AnimeNameBook.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(15);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0");
        });
        services.AddSingleton<HappyMix.Application.Abstractions.Media.IAnimeNames, HappyMix.Infrastructure.Media.AnimeNameBook>();
        services.AddSingleton<HappyMix.Application.Abstractions.Media.IReleaseDates, HappyMix.Infrastructure.Media.ReleaseDates>();
        services.AddSingleton<HappyMix.Application.Abstractions.Events.IEventStore, SqliteEventStore>();
        services.AddSingleton<IMatchAnnouncementStateFactory, SqliteMatchAnnouncementStateFactory>();
        services.AddOptions<StorageOptions>()
            .Bind(configuration.GetSection(StorageOptions.SectionName));
        services.AddDbContextFactory<HappyMixDbContext>((provider, options) =>
        {
            var storage = provider.GetRequiredService<IOptions<StorageOptions>>().Value;
            string path = Path.GetFullPath(storage.DatabasePath);
            var connection = new SqliteConnectionStringBuilder
            {
                DataSource = path,
                Mode = SqliteOpenMode.ReadWriteCreate,
                // A page asks dozens of questions, and opening the file for each took most of the time.
                Pooling = true,
                DefaultTimeout = 30
            };
            options.UseSqlite(connection.ToString());
        });
        services.AddSingleton<IMatchAnnouncementState>(provider => new SqliteMatchAnnouncementState(
            provider.GetRequiredService<IDbContextFactory<HappyMixDbContext>>(),
            provider.GetRequiredService<IOptions<StorageOptions>>(),
            configuration.GetValue<string>("Discord:AnnouncementChannelId") ?? "default"));

        services
            .AddOptions<PandaScoreOptions>()
            .Bind(configuration.GetSection(PandaScoreOptions.SectionName));
        services.AddHttpClient<PandaScoreClient>((provider, client) =>
        {
            var options = provider
                .GetRequiredService<Microsoft.Extensions.Options.IOptions<PandaScoreOptions>>()
                .Value;
            client.BaseAddress = new Uri(options.BaseUrl);
        });
        services.AddTransient<IPandaScoreClient>(provider => provider.GetRequiredService<PandaScoreClient>());
        services.AddTransient<IGuildMatchFeed>(provider => provider.GetRequiredService<PandaScoreClient>());
        services.AddHttpClient(PandaScoreTeamDirectory.HttpClientName, (provider, client) =>
            client.BaseAddress = new Uri(provider.GetRequiredService<Microsoft.Extensions.Options.IOptions<PandaScoreOptions>>().Value.BaseUrl));
        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton<IEsportsTeamDirectory, PandaScoreTeamDirectory>();
        services.AddSingleton<IEsportsTeamHistory, PandaScoreTeamHistory>();
        services.AddOptions<HappyMix.Infrastructure.Odds.OddsLinkOptions>().Bind(configuration.GetSection(HappyMix.Infrastructure.Odds.OddsLinkOptions.SectionName));
        services.AddHttpClient(HappyMix.Infrastructure.Odds.OddsLinkClient.HttpClientName, client =>
        {
            client.BaseAddress = new Uri("https://oddslink.app/");
            client.Timeout = TimeSpan.FromSeconds(8);
        });
        services.AddSingleton<IBookmakerOdds, HappyMix.Infrastructure.Odds.OddsLinkClient>();

        return services;
    }

    /// <summary>Creates the data directory and applies versioned migrations before workers start.</summary>
    /// <param name="services">The application's service provider.</param>
    /// <param name="cancellationToken">Cancels migration work.</param>
    /// <returns>A task completing when storage is ready; failures stop startup.</returns>
    public static async Task InitializeDatabaseAsync(
        this IServiceProvider services, CancellationToken cancellationToken = default)
    {
        var storage = services.GetRequiredService<IOptions<StorageOptions>>().Value;
        ArgumentException.ThrowIfNullOrWhiteSpace(storage.DatabasePath);
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(storage.DatabasePath))!);
        var factory = services.GetRequiredService<IDbContextFactory<HappyMixDbContext>>();
        await using var context = await factory.CreateDbContextAsync(cancellationToken);
        await context.Database.MigrateAsync(cancellationToken);
        if (services.GetService<SqliteBotConfiguration>() is { } bot)
            await bot.LoadAsync(cancellationToken);
    }
}
