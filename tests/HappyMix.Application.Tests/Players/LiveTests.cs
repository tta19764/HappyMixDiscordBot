using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Live;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Guilds;
using HappyMix.Application.Live;
using HappyMix.Application.Players;
using HappyMix.Application.Tests.Persistence;
using HappyMix.Bot.Services;
using HappyMix.Infrastructure.Steam;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Players;

/// <summary>Live: opt-in sharing, who gets messages, which games matter and how often.</summary>
public sealed class LiveTests
{
    private const ulong Guild = 1, Kai = 10, Mira = 20, Taro = 30, Outsider = 40;
    private const string KaiSteam = "76561198000000001";

    [Fact]
    public async Task OnlyMembersShareAndOnlyOrganizersPostInTheChannel()
    {
        using var fixture = await Fixture.CreateAsync();
        var sender = fixture.Sender;
        Guid groupId = await fixture.CreateGroupAsync();

        var live = (await sender.Send(new SetLiveSharingCommand(Actor(Mira), groupId, Share: true, Notify: false))).Value;
        Assert.Equal((true, false, 1), (live.Share, live.Notify, live.Sharers));
        Assert.True((await sender.Send(new SetLiveSharingCommand(Actor(Outsider), groupId, true, true))).IsFailure);
        Assert.Equal("Live.Forbidden", (await sender.Send(new SetLiveChannelCommand(Actor(Mira), groupId, true))).Error.Code);
        Assert.True((await sender.Send(new SetLiveChannelCommand(Actor(Kai), groupId, true))).Value.PostInChannel);
    }

    [Fact]
    public async Task StartingAGameTheGroupCaresAboutMessagesMembersOnceInTheCooldown()
    {
        using var fixture = await Fixture.CreateAsync();
        var sender = fixture.Sender;
        Guid groupId = await fixture.CreateGroupAsync();
        await sender.Send(new SetLiveSharingCommand(Actor(Kai), groupId, Share: true, Notify: false));
        await sender.Send(new SetLiveSharingCommand(Actor(Mira), groupId, Share: false, Notify: true));
        await sender.Send(new AddPlayerGameCommand(Taro, "Helldivers 2", null, null, null, GamePreference.Want));

        // A game nobody in the group plays or wants: recorded, no message.
        Assert.Equal(0, (await sender.Send(new ReportPlayingCommand(Kai, "Solitaire", "discord"))).Value);
        // The group's own game: Mira, who asked for messages, gets one.
        Assert.Equal(1, (await sender.Send(new ReportPlayingCommand(Kai, "Dota 2", "discord"))).Value);
        var notice = Assert.Single(fixture.Notices);
        Assert.Equal((Kai, "Dota 2", "Squad", false), (notice.PlayerId, notice.Game, notice.GroupName, notice.PostInChannel));
        Assert.Equal([Mira], notice.DmRecipients);

        // Repeats of the open session, and restarting inside the cooldown, stay quiet.
        Assert.Equal(0, (await sender.Send(new ReportPlayingCommand(Kai, "dota 2", "discord"))).Value);
        await sender.Send(new ReportPlayingCommand(Kai, null, "discord"));
        Assert.Equal(0, (await sender.Send(new ReportPlayingCommand(Kai, "Dota 2", "discord"))).Value);
        fixture.Clock.Advance(LiveRules.Cooldown);
        await sender.Send(new ReportPlayingCommand(Kai, null, "discord"));
        Assert.Equal(1, (await sender.Send(new ReportPlayingCommand(Kai, "Dota 2", "discord"))).Value);

        // A game another member wants counts too, and names them.
        Assert.Equal(1, (await sender.Send(new ReportPlayingCommand(Kai, "Helldivers 2", "discord"))).Value);
        Assert.Equal([Taro], fixture.Notices[^1].AlsoWant);

        var view = (await sender.Send(new GetGroupLiveQuery(Actor(Mira), groupId))).Value;
        Assert.Equal(("Helldivers 2", Kai), (Assert.Single(view.Playing).Game, view.Playing[0].UserId));
        Assert.Contains(view.Recent, session => session.Game == "Dota 2");

        // Someone who doesn't share is never reported, whatever they play.
        Assert.Equal(0, (await sender.Send(new ReportPlayingCommand(Mira, "Dota 2", "discord"))).Value);
    }

    [Fact]
    public async Task MembersWhoArentFreeOrAreInDoNotDisturbAreLeftOut()
    {
        using var fixture = await Fixture.CreateAsync();
        var sender = fixture.Sender;
        Guid groupId = await fixture.CreateGroupAsync();
        await sender.Send(new SetLiveSharingCommand(Actor(Kai), groupId, Share: true, Notify: false));
        await sender.Send(new SetLiveSharingCommand(Actor(Mira), groupId, Share: false, Notify: true));
        await sender.Send(new SetLiveSharingCommand(Actor(Taro), groupId, Share: false, Notify: true));
        await sender.Send(new AddPlayerGameCommand(Taro, "Dota 2", null, null, null, GamePreference.Want));
        var now = fixture.Clock.UtcNow; // Friday 18:00 UTC
        var hours = fixture.Storage.GetRequiredService<IAvailabilityStore>();

        // Mira is free only later tonight; Taro is in do-not-disturb until 19:00.
        await hours.SaveAsync(Guild, Mira, null, now.AddHours(2), now.AddHours(5));
        await sender.Send(new HappyMix.Application.Quiet.AddQuietWeeklyCommand(Taro, [DayOfWeek.Friday], "17:00", "19:00", false, "UTC"));
        Assert.Equal(0, (await sender.Send(new ReportPlayingCommand(Kai, "Dota 2", "discord"))).Value);
        Assert.Empty(fixture.Notices);

        // With the channel on, the post still goes out, but names nobody who can't join now.
        await sender.Send(new SetLiveChannelCommand(Actor(Kai), groupId, true));
        await sender.Send(new ReportPlayingCommand(Kai, null, "discord"));
        Assert.Equal(1, (await sender.Send(new ReportPlayingCommand(Kai, "Dota 2", "discord"))).Value);
        Assert.Equal((0, 0), (fixture.Notices[^1].DmRecipients.Count, fixture.Notices[^1].AlsoWant.Count));

        // 20:00: Taro's do-not-disturb is over, and Mira's hours have started.
        fixture.Clock.Advance(LiveRules.Cooldown);
        await sender.Send(new ReportPlayingCommand(Kai, null, "discord"));
        Assert.Equal(1, (await sender.Send(new ReportPlayingCommand(Kai, "Dota 2", "discord"))).Value);
        Assert.Equal([Mira, Taro], fixture.Notices[^1].DmRecipients.Order());
        Assert.Equal([Taro], fixture.Notices[^1].AlsoWant);
    }

    [Fact]
    public async Task SteamIsAskedOnlyAboutVerifiedAccountsOfSharers()
    {
        using var fixture = await Fixture.CreateAsync();
        var sender = fixture.Sender;
        Guid groupId = await fixture.CreateGroupAsync();
        await sender.Send(new SetLiveSharingCommand(Actor(Kai), groupId, Share: true, Notify: false));
        await sender.Send(new SetLiveSharingCommand(Actor(Mira), groupId, Share: false, Notify: true));
        fixture.Steam.Playing[KaiSteam] = "Dota 2";

        await sender.Send(new LinkSteamCommand(Kai, KaiSteam)); // pasted, not proven
        Assert.Equal(0, (await sender.Send(new SyncSteamPlayingCommand())).Value);
        await sender.Send(new LinkDiscordSteamCommand(Kai, KaiSteam, DiscordVerified: true));
        Assert.Equal(1, (await sender.Send(new SyncSteamPlayingCommand())).Value);
        Assert.Equal("Dota 2", Assert.Single((await sender.Send(new GetGroupLiveQuery(Actor(Mira), groupId))).Value.Playing).Game);

        // Steam often drops a game for one answer: it stays for the grace, then ends.
        fixture.Steam.Playing.Clear();
        await sender.Send(new SyncSteamPlayingCommand());
        Assert.Single((await sender.Send(new GetGroupLiveQuery(Actor(Mira), groupId))).Value.Playing);
        fixture.Clock.Advance(PlayRules.SteamGrace + TimeSpan.FromMinutes(1));
        await sender.Send(new SyncSteamPlayingCommand());
        Assert.Empty((await sender.Send(new GetGroupLiveQuery(Actor(Mira), groupId))).Value.Playing);
    }

    [Fact]
    public async Task SteamAndDiscordMakeOnePlayLineAndDiscordFillsIn()
    {
        using var fixture = await Fixture.CreateAsync();
        var sender = fixture.Sender;
        var timeline = fixture.Storage.GetRequiredService<IPlayTimelineStore>();
        var totals = fixture.Storage.GetRequiredService<HappyMix.Application.Abstractions.Activity.ILeaderboardStore>();
        var start = fixture.Clock.UtcNow;

        // Discord saw Dota 2 ten minutes before the bot heard of it; Steam then sees the same game: one line, both sources.
        await sender.Send(new ReportPlayingCommand(Kai, "Dota 2", "discord", start.AddMinutes(-10)));
        await sender.Send(new LinkDiscordSteamCommand(Kai, KaiSteam, DiscordVerified: true));
        fixture.Steam.Playing[KaiSteam] = "Dota 2";
        fixture.Clock.Advance(TimeSpan.FromMinutes(2));
        await sender.Send(new SyncSteamPlayingCommand());
        var now = await timeline.GetNowAsync(Kai);
        Assert.Equal(("Dota 2", PlaySources.Steam | PlaySources.Discord, start.AddMinutes(-10)), (now!.Game, now.Sources, now.Started));

        // Steam drops out (offline), Discord still shows it: the same stretch goes on.
        fixture.Steam.Playing.Clear();
        fixture.Clock.Advance(TimeSpan.FromMinutes(10));
        await sender.Send(new SyncSteamPlayingCommand());
        Assert.Equal(start.AddMinutes(-10), (await timeline.GetNowAsync(Kai))!.Started);

        // Steam shows another game: Steam wins; the first game is counted up to now.
        fixture.Steam.Playing[KaiSteam] = "Helldivers 2";
        await sender.Send(new SyncSteamPlayingCommand());
        Assert.Equal("Helldivers 2", (await timeline.GetNowAsync(Kai))!.Game);
        var played = await totals.PlayedAsync(Kai, null);
        Assert.Equal(("Dota 2", 22 * 60L, 3), (played[0].Game, played[0].Seconds, played[0].Sources));

        // Pictures: looked up once by name, misses remembered too.
        var mine = (await sender.Send(new GetMyPlayingQuery(Kai, DateOnly.FromDateTime(start.UtcDateTime)))).Value;
        Assert.Equal(("https://shared.steamstatic.com/dota.jpg", null), (mine.Picture("dota 2"), mine.Picture("Helldivers 2")));
        await sender.Send(new GetMyPlayingQuery(Kai, DateOnly.FromDateTime(start.UtcDateTime)));
        Assert.Equal(2, fixture.Art.Asked);

        // Apps aren't games; a hidden game isn't counted and loses its time.
        await sender.Send(new ReportPlayingCommand(Mira, "Spotify", "discord"));
        Assert.Null(await timeline.GetNowAsync(Mira));
        await sender.Send(new HidePlayedGameCommand(Kai, "dota 2", Hide: true));
        Assert.DoesNotContain(await totals.PlayedAsync(Kai, null), game => game.Game == "Dota 2");

        // Turning sharing off ends the game at once and keeps nothing new.
        for (int check = 0; check < 15; check++) // Steam is asked every two minutes
        {
            fixture.Clock.Advance(TimeSpan.FromMinutes(2));
            await sender.Send(new SyncSteamPlayingCommand());
        }
        await sender.Send(new SetPlaySettingsCommand(Kai, Share: false, UseSteam: true, UseDiscord: true));
        Assert.Null(await timeline.GetNowAsync(Kai));
        Assert.Equal(30 * 60L, Assert.Single(await totals.PlayedAsync(Kai, null)).Seconds);
        await sender.Send(new SyncSteamPlayingCommand());
        Assert.Null(await timeline.GetNowAsync(Kai));
    }

    [Fact]
    public async Task GamesNobodyConfirmsEndAtTheLastSighting()
    {
        using var fixture = await Fixture.CreateAsync();
        var sender = fixture.Sender;
        var timeline = fixture.Storage.GetRequiredService<IPlayTimelineStore>();
        await sender.Send(new ReportPlayingCommand(Taro, "Minecraft", "discord"));
        fixture.Clock.Advance(TimeSpan.FromMinutes(5));
        await sender.Send(new ReportPlayingCommand(Taro, "Minecraft", "discord")); // the sweep confirms it
        fixture.Clock.Advance(PlayRules.StaleAfter - TimeSpan.FromMinutes(1));
        Assert.Equal(0, (await sender.Send(new CloseStalePlayingCommand())).Value);
        fixture.Clock.Advance(TimeSpan.FromMinutes(2));
        Assert.Equal(1, (await sender.Send(new CloseStalePlayingCommand())).Value);
        Assert.Null(await timeline.GetNowAsync(Taro));
        var played = Assert.Single(await fixture.Storage.GetRequiredService<HappyMix.Application.Abstractions.Activity.ILeaderboardStore>().PlayedAsync(Taro, null));
        Assert.Equal(5 * 60L, played.Seconds);
    }

    [Fact]
    public async Task AdminsSeeMembersChoicesAndWhatTheBotRecorded()
    {
        using var fixture = await Fixture.CreateAsync();
        var sender = fixture.Sender;
        var groupId = await fixture.CreateGroupAsync();
        await sender.Send(new SetLiveSharingCommand(Actor(Mira), groupId, Share: true, Notify: true));
        await sender.Send(new SetPlaySettingsCommand(Taro, Share: true, UseSteam: false, UseDiscord: true));
        await sender.Send(new ReportPlayingCommand(Taro, "Vintage Story", "discord"));

        var settings = (await sender.Send(new GetMemberSettingsQuery(Guild, [Mira, Taro, Kai]))).Value.ToDictionary(item => item.UserId);
        Assert.Equal((1, 1), (settings[Mira].TellsGroups, settings[Mira].NotifiedGroups));
        Assert.True(settings[Kai].Play.Share); // on until they turn it off
        Assert.False(settings[Taro].Play.UseSteam);
        Assert.Equal(("Vintage Story", "Vintage Story"), (settings[Taro].Now?.Game, settings[Taro].DiscordOpen?.Game));
        Assert.Equal(0, (await sender.Send(new GetMemberSettingsQuery(Guild + 1, [Mira]))).Value[0].TellsGroups); // another server's groups
    }

    [Fact]
    public void SteamStatusesAndNoticeTextAreRead()
    {
        using var summaries = JsonDocument.Parse($$$"""
            {"response":{"players":[{"steamid":"{{{KaiSteam}}}","gameextrainfo":"Dota 2"},{"steamid":"76561198000000002"},{"steamid":"bad","gameextrainfo":"X"}]}}
            """);
        Assert.Equal([(KaiSteam, "Dota 2")], SteamDirectory.ParsePlaying(summaries.RootElement).ToArray());

        var notice = new LiveNotice(Guild, Guid.NewGuid(), "Squad", Kai, "Dota_2", [Taro], [Mira], false);
        string text = DiscordLiveNotifier.Text(notice, "en");
        Assert.Contains("<@10>", text, StringComparison.Ordinal);
        Assert.Contains("Dota\\_2", text, StringComparison.Ordinal);
        Assert.Contains("<@30>", text, StringComparison.Ordinal);
    }

    private static GroupActor Actor(ulong user) => new(Guild, user, false);

    private sealed class Fixture : IDisposable
    {
        public FakeArt Art { get; } = new();
        private SqliteTestDatabase database = null!;
        private ServiceProvider application = null!;
        public PlayerGameTests.FakeSteam Steam { get; } = new();
        public MutableClock Clock { get; } = new(new DateTimeOffset(2026, 11, 20, 18, 0, 0, TimeSpan.Zero));
        public List<LiveNotice> Notices { get; } = [];
        public ISender Sender => application.GetRequiredService<ISender>();
        public IServiceProvider Storage => database.Services;

        public static async Task<Fixture> CreateAsync()
        {
            var fixture = new Fixture { database = await SqliteTestDatabase.CreateAsync() };
            var storage = fixture.database.Services;
            fixture.application = new ServiceCollection().AddLogging()
                .AddSingleton(storage.GetRequiredService<IGuildGroupStore>())
                .AddSingleton(storage.GetRequiredService<IGuildSettingsStore>())
                .AddSingleton(storage.GetRequiredService<IAccountLinkStore>())
                .AddSingleton(storage.GetRequiredService<IPlayerGameStore>())
                .AddSingleton(storage.GetRequiredService<ILiveStore>())
                .AddSingleton(storage.GetRequiredService<IPlayTimelineStore>())
                .AddSingleton(storage.GetRequiredService<HappyMix.Application.Abstractions.Activity.ILeaderboardStore>())
                .AddSingleton(storage.GetRequiredService<IAvailabilityStore>())
                .AddSingleton(storage.GetRequiredService<HappyMix.Application.Abstractions.Quiet.IQuietStore>())
                .AddSingleton(storage.GetRequiredService<HappyMix.Application.Abstractions.Stats.IGameStatsStore>())
                .AddSingleton<IClock>(fixture.Clock)
                .AddSingleton<ISteamDirectory>(fixture.Steam)
                .AddSingleton(storage.GetRequiredService<HappyMix.Application.Abstractions.Clips.IClipStore>())
                .AddSingleton<HappyMix.Application.Abstractions.Clips.IGameArtLookup>(fixture.Art)
                .AddSingleton<ILiveNotifier>(new Recorder(fixture.Notices))
                .AddApplication().BuildServiceProvider();
            return fixture;
        }

        /// <summary>"Squad": Kai organizes, Mira and Taro are members, Dota 2 is its game.</summary>
        public async Task<Guid> CreateGroupAsync()
        {
            var groups = database.Services.GetRequiredService<IGuildGroupStore>();
            await groups.UpdateAsync(Guild, "Squad", _ => new GuildGroup("Squad", Kai, [Kai, Mira, Taro], []));
            var groupId = (await groups.ListAsync(Guild)).Single().Id;
            await groups.SaveGameAsync(Guild, new GroupGame(Guid.NewGuid(), groupId, "Dota 2", GroupGame.SteamProvider, "570"));
            return groupId;
        }

        public void Dispose()
        {
            application?.Dispose();
            database?.Dispose();
        }
    }

    private sealed class Recorder(List<LiveNotice> notices) : ILiveNotifier
    {
        public Task NotifyAsync(LiveNotice notice, CancellationToken cancellationToken)
        {
            notices.Add(notice);
            return Task.CompletedTask;
        }
    }

    /// <summary>Steam pictures by name: Dota 2 has one, other games none; counts the lookups.</summary>
    internal sealed class FakeArt : HappyMix.Application.Abstractions.Clips.IGameArtLookup
    {
        public int Asked { get; private set; }

        public Task<(bool Found, string? Url)> FindAsync(string gameName, CancellationToken cancellationToken = default)
        {
            Asked++;
            return Task.FromResult((true, gameName.Equals("Dota 2", StringComparison.OrdinalIgnoreCase) ? "https://shared.steamstatic.com/dota.jpg" : (string?)null));
        }
    }

    internal sealed class MutableClock(DateTimeOffset now) : IClock
    {
        private DateTimeOffset current = now;
        public DateTimeOffset UtcNow => current;
        public void Advance(TimeSpan by) => current += by;
    }
}
