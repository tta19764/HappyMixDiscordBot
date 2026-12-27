using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Settings;
using Discord;
using Discord.Interactions;
using Discord.WebSocket;
using HappyMix.Application.Guilds;
using HappyMix.Application.Matches.SynchronizeMatches;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Bot.Jobs;
using HappyMix.Bot.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Quartz;

namespace HappyMix.Bot.Configuration;

/// <summary>
/// Provides dependency-injection registrations for the Discord adapter and scheduled jobs.
/// </summary>
public static class DependencyInjection
{
    /// <summary>
    /// Adds all services required to host the Discord bot and its Quartz jobs.
    /// </summary>
    /// <param name="services">The service collection to update.</param>
    /// <param name="configuration">The application configuration containing Discord settings.</param>
    /// <returns>The same service collection so registrations can be chained.</returns>
    public static IServiceCollection AddBot(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.AddDiscord(configuration);
        services.AddScheduledJobs();

        return services;
    }

    private static void AddDiscord(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        // Options bind from appsettings and environment variables. For example,
        // Discord__Token overrides Discord:Token without placing a secret in source control.
        services
            .AddOptions<DiscordOptions>()
            .Bind(configuration.GetSection(DiscordOptions.SectionName))
            .Validate(options => options.MaxFollowedTeamsPerGame > 0 && options.MaxTwitchChannelsPerGame > 0,
                "Discord subscription limits must be positive.")
            .ValidateOnStart();

        // Stored logs for the admin Logs tab: the provider queues entries, the writer stores and prunes them.
        services.AddSingleton<HappyMix.Bot.Logging.DatabaseLoggerProvider>();
        services.AddSingleton<ILoggerProvider>(provider => provider.GetRequiredService<HappyMix.Bot.Logging.DatabaseLoggerProvider>());
        services.AddHostedService<HappyMix.Bot.Logging.DatabaseLogWriter>();

        // Starting values for servers that haven't chosen their own language or broadcast preferences.
        services.AddOptions<CommunityDefaults>()
            .Bind(configuration.GetSection("CommunityDefaults"))
            .Validate(options => CommunityDefaults.Normalize(options.Language) is not null && options.Discovery().IsValid,
                "CommunityDefaults needs Language en, uk or ru and valid stream preference lists.")
            .ValidateOnStart();
        // Read again after every change: the bot's owner can change these while it runs.
        services.AddSingleton<Microsoft.Extensions.Options.IOptions<CommunityDefaults>, LiveOptions<CommunityDefaults>>();

        // Guilds is the minimum gateway intent required by the current slash-command-only bot.
        // Add privileged intents here only when a feature actually needs them.
        var socketConfig = new DiscordSocketConfig
        {
            // GuildMessagePolls delivers poll votes so Discord polls stay in step with the dashboard; it isn't privileged.
            // GuildPresences (privileged) only when Live should read Discord "Playing" statuses: it must also be switched on
            // in the Discord Developer Portal, or Discord refuses the connection.
            GatewayIntents = GatewayIntents.Guilds | GatewayIntents.GuildVoiceStates | GatewayIntents.GuildMessagePolls
                | (LivePresenceWatcher.Enabled(configuration) ? GatewayIntents.GuildPresences : GatewayIntents.None)
                // GuildMessages + MessageContent (privileged) let links posted in CS2 map channels go into the utility library.
                | (UtilityChannelWatcher.Enabled(configuration) ? GatewayIntents.GuildMessages | GatewayIntents.MessageContent : GatewayIntents.None)
                // The same two let Outplayed clip links posted in public channels go into the clip library.
                | (OutplayedClipWatcher.Enabled(configuration) ? GatewayIntents.GuildMessages | GatewayIntents.MessageContent : GatewayIntents.None)
                // GuildMessages (not privileged) lets Activity count messages per member and channel; the text isn't read.
                | (ActivityTracker.Enabled(configuration) ? GatewayIntents.GuildMessages : GatewayIntents.None)
                // GuildMembers (privileged: "Server Members Intent" in the Developer Portal) tells the join queue who joins and leaves.
                | (NewcomerWatcher.Enabled(configuration) ? GatewayIntents.GuildMembers : GatewayIntents.None),
            LogGatewayIntentWarnings = true,
            // DAVE end-to-end voice encryption, which Discord requires in voice channels: only when libdave sits next to the app.
            EnableVoiceDaveEncryption = !HappyMix.Bot.Preview.PreviewMode.Enabled(configuration) && HappyMix.Bot.Services.SoundpadPlayer.DaveAvailable()
        };
        // Local preview: a pretend Discord inside the process instead of the real one.
        if (HappyMix.Bot.Preview.PreviewMode.Enabled(configuration))
            HappyMix.Bot.Preview.PreviewMode.AddPreview(services, socketConfig);
        services.AddSingleton(socketConfig);

        // DiscordSocketClient and InteractionService hold connection and command state,
        // so one shared instance of each must be used for the entire process lifetime.
        services.AddSingleton<DiscordSocketClient>();
        services.AddSingleton<IGroupRoleGateway, DiscordGroupRoleGateway>();
        services.AddSingleton<IMemberDirectory, DiscordMemberDirectory>();
        services.AddSingleton<IGuildMemberGateway, DiscordGuildMemberGateway>();
        services.AddSingleton<LiveHub>();
        services.AddSingleton<DashboardNotices>();
        services.AddHttpClient(FirebaseMessaging.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(10));
        services.AddSingleton<FirebaseMessaging>();
        services.AddSingleton<PhonePushes>();
        services.AddSingleton<HappyMix.Application.Abstractions.Notifications.IPhonePushes>(provider => provider.GetRequiredService<PhonePushes>());
        services.AddHostedService(provider => provider.GetRequiredService<PhonePushes>());
        services.AddSingleton<CoinRoles>();
        services.AddTransient(typeof(MediatR.IPipelineBehavior<,>), typeof(LiveNoticeBehavior<,>));
        services.AddSingleton<DiscordEventNotifier>();
        services.AddSingleton<HappyMix.Application.Abstractions.Events.IEventNotifier, NoticingEventNotifier>();
        services.AddSingleton(static provider =>
            new InteractionService(provider.GetRequiredService<DiscordSocketClient>().Rest));
        services.AddHttpClient("Twitch", client => client.Timeout = TimeSpan.FromSeconds(5));
        services.AddSingleton<TwitchLiveStreams>();
        services.AddHttpClient("SteamNews", client => client.Timeout = TimeSpan.FromSeconds(10));
        services.AddHttpClient(SteamArt.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(8);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("HappyMixBot/1.0");
        });
        services.AddSingleton<SteamArt>();
        services.AddSingleton<GameNewsService>();
        services.AddSingleton<PhasmoPatches>();
        services.AddSingleton<HappyMix.Application.Phasmophobia.IGamePatches>(provider => provider.GetRequiredService<PhasmoPatches>());
        // Utility video links: redirects are read, not followed, so a TikTok short link shows where it goes.
        services.AddHttpClient(UtilityLibrary.HttpClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; HappyMixBot/1.0)");
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddSingleton<UtilityLibrary>();
        services.AddSingleton<HappyMix.Application.Abstractions.Utility.IUtilityLibrary>(provider => provider.GetRequiredService<UtilityLibrary>());
        services.AddHostedService<UtilityChannelWatcher>();
        services.AddSingleton<OutplayedClipWatcher>();
        services.AddHostedService(provider => provider.GetRequiredService<OutplayedClipWatcher>());
        Microsoft.Extensions.DependencyInjection.Extensions.ServiceCollectionDescriptorExtensions.TryAddSingleton<IVoiceLink, DiscordVoiceLink>(services);
        Microsoft.Extensions.DependencyInjection.Extensions.ServiceCollectionDescriptorExtensions.TryAddSingleton<IServerEmotes, DiscordServerEmotes>(services);
        services.AddSingleton<SoundpadPlayer>();
        services.AddSingleton<HappyMix.Application.Abstractions.Soundpad.ISoundpadVoice>(provider => provider.GetRequiredService<SoundpadPlayer>());
        services.AddHostedService(provider => provider.GetRequiredService<SoundpadPlayer>());
        services.AddSingleton<ActivityTracker>();
        services.AddHostedService(provider => provider.GetRequiredService<ActivityTracker>());
        services.AddSingleton<VoiceHabitTracker>();
        if (ActivityTracker.Enabled(configuration))
            services.AddHostedService(provider => provider.GetRequiredService<VoiceHabitTracker>());
        services.AddSingleton<NewcomerWatcher>();
        services.AddHostedService(provider => provider.GetRequiredService<NewcomerWatcher>());
        services.AddSingleton<HappyMix.Application.Abstractions.News.IGameNewsGateway, DiscordGameNewsGateway>();
        services.AddSingleton<DiscordLiveNotifier>();
        services.AddSingleton<HappyMix.Application.Abstractions.Live.ILiveNotifier>(provider => provider.GetRequiredService<DiscordLiveNotifier>());
        services.AddSingleton<HappyMix.Application.Abstractions.Quiet.IHeldMessageSender>(provider => provider.GetRequiredService<DiscordLiveNotifier>());
        services.AddSingleton<HappyMix.Application.Abstractions.Quiet.IHeldMessageSender, HeldGroupInviteSender>();
        services.AddHostedService<LivePageWatcher>();
        services.AddSingleton<LivePresenceWatcher>();
        services.AddHostedService(provider => provider.GetRequiredService<LivePresenceWatcher>());
        services.AddDataProtection();
        services.AddSingleton<HappyMix.Application.Abstractions.Parcels.ISecretBox, SecretBox>();
        services.AddSingleton<HappyMix.Application.Abstractions.Streaks.IStreakNotifier, DiscordStreakNotifier>();
        services.AddSingleton<DiscordParcelNotifier>();
        services.AddSingleton<HappyMix.Application.Abstractions.Parcels.IParcelNotifier>(provider => provider.GetRequiredService<DiscordParcelNotifier>());
        services.AddSingleton<HappyMix.Application.Abstractions.Quiet.IHeldMessageSender>(provider => provider.GetRequiredService<DiscordParcelNotifier>());
        services.AddSingleton<NotificationChannels>();
        services.AddSingleton<EventNotificationSettings>();
        services.AddSingleton<PollMessages>();
        services.AddSingleton<DiscordGroupNotifier>();
        services.AddSingleton<IGroupNotifier, NoticingGroupNotifier>();
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IRecapPublisher, DiscordRecapPublisher>();
        services.AddSingleton<HappyMix.Application.Esports.IEsportsWeekPublisher, DiscordEsportsWeekPublisher>();
        services.AddHttpClient(HeroEmojis.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(8));
        services.AddSingleton<HeroEmojis>();
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IDotaMetaPublisher, DiscordDotaMetaPublisher>();
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IHeroComboPublisher, DiscordHeroComboPublisher>();
        services.AddSingleton<HappyMix.Application.Abstractions.Stats.IFaceitPublisher, DiscordFaceitPublisher>();
        services.AddSingleton<RankEmojis>();
        services.AddSingleton<HappyMix.Application.Abstractions.Dashboard.IProfilePublisher, DiscordProfilePublisher>();
        services.AddSingleton<HappyMix.Application.Abstractions.Quiet.IHeldMessageSender>(provider => provider.GetRequiredService<DiscordGroupNotifier>());
        services.AddSingleton<DiscordMatchAnnouncementPublisher>();
        services.AddSingleton<IGuildAnnouncementPublisher>(provider =>
            provider.GetRequiredService<DiscordMatchAnnouncementPublisher>());
        services.AddSingleton<IMatchAnnouncementPublisher>(provider =>
            provider.GetRequiredService<DiscordMatchAnnouncementPublisher>());

        // The hosted service owns only the persistent Discord connection lifecycle.
        services.AddHostedService<DiscordBotWorker>();
    }

    private static void AddScheduledJobs(this IServiceCollection services)
    {
        services.AddQuartz(static scheduler =>
        {
            // The first runs are spread out, so a start doesn't do everything at once.
            Repeat<SynchronizeMatchesJob>("synchronize-esports-matches");
            Repeat<DispatchEventMessagesJob>("dispatch-event-messages");
            Repeat<PublishEventChannelsJob>("publish-event-channels");
            Repeat<PublishPollsJob>("publish-polls");
            Repeat<ReleaseHeldMessagesJob>("release-held-messages");
            Repeat<PublishReleaseNotesJob>("publish-release-notes");
            Repeat<SyncSteamPlayingJob>("sync-steam-playing");
            Repeat<PublishGameNewsJob>("publish-game-news");
            Repeat<RefreshGameStatsJob>("refresh-game-stats", 2);
            Repeat<SteamInventoryJob>("steam-inventory", 2);
            Repeat<CheckParcelsJob>("check-parcels", 2);
            Repeat<RemindStreaksJob>("remind-streaks", 1);
            Repeat<RefreshAnimeJob>("refresh-anime", 1);
            Repeat<RenewReleaseDatesJob>("renew-release-dates", 2);
            Repeat<SweepPlayingJob>("sweep-playing", 3);
            Repeat<ReadBattlegroundsJob>("read-battlegrounds", 1);
            Repeat<WatchReleasesJob>("watch-releases", 3);
            Repeat<SendBirthdayAlertsJob>("send-birthday-alerts", 3);
            Repeat<RefreshMatchesJob>("refresh-matches", 4);
            Repeat<ReadFaceitMatchesJob>("read-faceit-matches", 5);
            Repeat<CoinsJob>("coins", 5);
            Repeat<PostWeeklyDigestsJob>("post-weekly-digests", 6);
            Repeat<PostEsportsWeeksJob>("post-esports-weeks", 7);
            Repeat<RunDotaMetaScheduleJob>("post-dota-meta", 8);
            Repeat<AwardWeeklyTitlesJob>("award-weekly-titles", 8);
            Repeat<CheckClipsJob>("check-clips", 12);
            Repeat<VoiceHabitsJob>("voice-habits", 15);

            void Repeat<TJob>(string name, int firstAfterMinutes = 0) where TJob : IJob
            {
                var key = new JobKey(name);
                scheduler.AddJob<TJob>(job => job.WithIdentity(key));
                scheduler.AddTrigger(trigger => (firstAfterMinutes == 0 ? trigger.StartNow() : trigger.StartAt(DateBuilder.FutureDate(firstAfterMinutes, IntervalUnit.Minute)))
                    .ForJob(key).WithIdentity(name + "-trigger")
                    .WithSimpleSchedule(schedule => schedule.WithIntervalInMinutes(BotJobs.Find(name)!.Every).RepeatForever()));
            }
        });
        // Before the scheduler starts, so the owner's own intervals count from the first run.
        services.AddSingleton<JobSchedule>();
        services.AddSingleton<IJobSchedule>(provider => provider.GetRequiredService<JobSchedule>());
        services.AddHostedService(provider => provider.GetRequiredService<JobSchedule>());

        // Allow an executing job to finish during graceful application shutdown.
        services.AddQuartzHostedService(options => options.WaitForJobsToComplete = true);
    }
}
