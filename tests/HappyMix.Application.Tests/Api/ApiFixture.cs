using HappyMix.Application.Abstractions.Utility;
using HappyMix.Application.Abstractions.Stats;
using System.Globalization;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using HappyMix.Api;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Esports;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Esports;
using HappyMix.Infrastructure;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace HappyMix.Application.Tests.Api;

/// <summary>The API in a test server with a temporary database and a made-up Discord: one server and four kinds of people.</summary>
internal sealed class ApiFixture : IAsyncDisposable
{
    public const ulong Server = 100, OtherServer = 101, Member = 1, Admin = 2, Owner = 3, Outsider = 4, Organizer = 5, OwnerAndAdmin = 6;
    public const string Base = "/api/v1/servers/100/";

    private readonly string folder = Path.Combine(Path.GetTempPath(), "HappyMix-tests", Guid.NewGuid().ToString("N"));
    private readonly List<HttpClient> clients = [];
    private WebApplication app = null!;

    public FakeDiscord Discord { get; } = new();
    public FakeAdministration Administration { get; } = new();
    public Roles.FakeServerRoles Roles { get; } = new();
    public FakeJobs Jobs { get; } = new();
    public FakePushes Pushes { get; } = new();
    public Calendar.FakeDates Dates { get; } = new();
    public FakeCsFloat CsFloat { get; } = new();
    public FakeListings Listings { get; } = new();
    public Barotrauma.FakeWorkshop Workshop { get; } = new();
    public Parcels.FakeTracker Tracker { get; } = new();
    public Parcels.FakeParcelNotifier ParcelNotifier { get; } = new();
    public Streaks.FakeStreakNotifier StreakNotifier { get; } = new();
    public FakeEsports Matches { get; } = new();
    public FakeNews News { get; } = new();
    public FakeMeta Meta { get; } = new();
    public Players.BattlegroundsTests.FakeSource Battlegrounds { get; } = new();
    public FakeCombos Combos { get; } = new();
    public FakeFaceit FaceitPosts { get; } = new();
    public FakeProfiles Profiles { get; } = new();
    public ISender Sender => app.Services.GetRequiredService<ISender>();
    public IServiceProvider Services => app.Services;
    public string ContentRoot => folder;

    public static GroupActor Actor(ulong user) => new(Server, user, false);

    public static async Task<ApiFixture> CreateAsync()
    {
        var fixture = new ApiFixture();
        Directory.CreateDirectory(Path.Combine(fixture.folder, "spa"));
        await File.WriteAllTextAsync(Path.Combine(fixture.folder, "spa", "index.html"), "<!doctype html><html lang=\"en\"><body>the site</body></html>");
        await File.WriteAllTextAsync(Path.Combine(fixture.folder, "spa", "guest.html"),
            "<!doctype html><html lang=\"en\"><head><meta name=\"theme-color\" content=\"#121417\" /><title>HappyMix</title></head><body>a guest</body></html>");
        Directory.CreateDirectory(Path.Combine(fixture.folder, "spa", "assets"));
        foreach (string ending in new[] { "", ".br", ".gz" })
            await File.WriteAllTextAsync(Path.Combine(fixture.folder, "spa", "assets", "page.js" + ending), "file" + ending);
        await File.WriteAllTextAsync(Path.Combine(fixture.folder, "spa", "assets", "font.woff2"), "font");
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Testing", ContentRootPath = fixture.folder });
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders();
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Storage:DatabasePath"] = Path.Combine(fixture.folder, "test.db"),
            ["Dashboard:OwnerIds:0"] = Owner.ToString(CultureInfo.InvariantCulture),
            ["Dashboard:OwnerIds:1"] = OwnerAndAdmin.ToString(CultureInfo.InvariantCulture)
        });
        builder.Services.AddApplication().AddInfrastructure(builder.Configuration);
        builder.Services.AddControllers().AddHappyMixApi();
        builder.Services.AddSingleton<IEsportsTeamDirectory, Teams>().AddSingleton<IGuildMatchFeed>(fixture.Matches)
            .AddSingleton<IEsportsTeamHistory>(fixture.Matches).AddSingleton<HappyMix.Application.Abstractions.News.IGameNewsGateway>(fixture.News)
            .AddSingleton<IDotaMetaSource>(fixture.Meta).AddSingleton<IHeroMetaSource>(fixture.Meta).AddSingleton<HappyMix.Application.Phasmophobia.IGamePatches>(fixture.Meta)
            .AddSingleton<HappyMix.Application.Hearthstone.IBattlegroundsSource>(fixture.Battlegrounds)
            .AddSingleton<IUtilityLibrary, FakeLibrary>().AddSingleton<IHeroComboPublisher>(fixture.Combos).AddSingleton<IFaceitPublisher>(fixture.FaceitPosts).AddSingleton<IProfilePublisher>(fixture.Profiles).AddSingleton<HappyMix.Application.Abstractions.Inventory.ICsFloatPrices>(fixture.CsFloat)
            .AddSingleton<HappyMix.Application.Abstractions.Inventory.ICsFloatListings>(fixture.Listings)
            .AddSingleton<HappyMix.Application.Abstractions.Barotrauma.IWorkshop>(fixture.Workshop);
        builder.Services.AddSingleton<HappyMix.Application.Abstractions.Parcels.IParcelTracker>(fixture.Tracker)
            .AddSingleton<HappyMix.Application.Abstractions.Parcels.IParcelNotifier>(fixture.ParcelNotifier)
            .AddSingleton<HappyMix.Application.Abstractions.Parcels.ISecretBox, Parcels.FakeSecrets>()
            .AddSingleton<HappyMix.Application.Abstractions.Streaks.IStreakNotifier>(fixture.StreakNotifier);
        builder.Services.AddSingleton<HappyMix.Application.Abstractions.Media.IAnimeNames, Anime.FakeNames>();
        builder.Services.AddSingleton<HappyMix.Application.Abstractions.Media.IAnimeSeasons, Anime.FakeSeasons>().AddSingleton<HappyMix.Application.Abstractions.Media.IReleaseDates>(fixture.Dates);
        builder.Services.AddSingleton<IDashboardDiscord>(fixture.Discord).AddSingleton<IApiHost, EnglishHost>()
            .AddSingleton<IGroupRoleGateway, NoRoles>().AddSingleton<IGuildMemberGateway, EveryoneIsHere>()
            .AddSingleton<HappyMix.Application.Abstractions.Roles.IServerRoles>(fixture.Roles)
            .AddSingleton<IServerAdministration>(fixture.Administration).AddSingleton<IJobSchedule>(fixture.Jobs)
            .AddSingleton<HappyMix.Application.Abstractions.Notifications.IPhonePushes>(fixture.Pushes)
            .AddSingleton<IEventNotifier, NoEvents>().AddSingleton<IGroupNotifier, NoGroups>()
            .AddSingleton<HappyMix.Application.Abstractions.Soundpad.ISoundpadVoice>(new HappyMix.Application.Tests.Soundpad.SoundpadTests.FakeVoice { In = { [Admin] = 70 } }).AddSingleton<HappyMix.Application.Abstractions.Soundpad.ISoundCodec, HappyMix.Application.Tests.Soundpad.SoundpadTests.FakeCodec>();
        builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
        {
            options.LoginPath = "/login";
            options.AnswerApiCallsWithStatusCodes();
        }).AddPhoneSignIns();
        var app = fixture.app = builder.Build();
        app.UseSiteFiles(fixture.folder);
        app.UseHappyMixApiErrors();
        app.UseRouting();
        app.UseAuthentication();
        app.UseAuthorization();
        app.UseOldAddresses();
        app.MapControllers();
        app.MapHappyMixApiDocument();
        app.MapSite(fixture.folder);
        app.MapAndroidDownload();
        app.MapGet("/test/signin/{id}", (HttpContext http, string id) => http.SignInAsync(new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Name, "user" + id)], CookieAuthenticationDefaults.AuthenticationScheme))));
        await app.Services.InitializeDatabaseAsync();
        await app.StartAsync();
        return fixture;
    }

    /// <summary>A browser: it keeps cookies and doesn't follow redirects. With <paramref name="token"/> it sends the antiforgery header.</summary>
    public async Task<HttpClient> SignInAsync(ulong? user, bool token = true)
    {
        var client = new HttpClient(new CookieJar(app.GetTestServer().CreateHandler())) { BaseAddress = new Uri("http://localhost") };
        clients.Add(client);
        if (user is not { } id)
            return client;
        (await client.GetAsync($"/test/signin/{id}")).EnsureSuccessStatusCode();
        if (token && await client.GetAsync("/api/v1/session") is { IsSuccessStatusCode: true } session)
            client.DefaultRequestHeaders.Add("RequestVerificationToken", (await session.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("csrfToken").GetString());
        return client;
    }

    public async ValueTask DisposeAsync()
    {
        clients.ForEach(client => client.Dispose());
        string connection = Persistence.SqliteTestDatabase.ConnectionOf(app.Services);
        await app.DisposeAsync();
        Persistence.SqliteTestDatabase.CloseFiles(connection);
        // Only this fixture's own temporary folder.
        if (Directory.Exists(folder))
            Directory.Delete(folder, recursive: true);
    }

    internal sealed class FakePushes : HappyMix.Application.Abstractions.Notifications.IPhonePushes
    {
        public bool Available { get; set; } = true;
        public void Send(HappyMix.Application.Abstractions.Notifications.PhonePush push) { }
    }

    internal sealed class FakeDiscord : IDashboardDiscord
    {
        private static readonly DashboardServerInfo Info = new(Server, "Test server", null, 4);
        public List<(ulong User, bool Fresh)> Lookups { get; } = [];
        public Dictionary<ulong, string> Banners { get; } = [];

        public Task<string?> BannerAsync(ulong userId, CancellationToken cancellationToken = default) => Task.FromResult(Banners.GetValueOrDefault(userId));
        public List<Guid> RefreshedPolls { get; } = [];

        public Task<DashboardMember?> FindMemberAsync(ulong guildId, ulong userId, bool fresh = false, CancellationToken cancellationToken = default)
        {
            lock (Lookups)
                Lookups.Add((userId, fresh));
            return Task.FromResult(guildId != Server || userId == Outsider ? null : new DashboardMember(Info, userId, userId is Admin or OwnerAndAdmin, userId is Admin or OwnerAndAdmin));
        }

        public async Task<IReadOnlyList<DashboardMember>> ListServersAsync(ulong userId, CancellationToken cancellationToken = default) =>
            await FindMemberAsync(Server, userId, false, cancellationToken) is { } member ? [member] : [];

        public Task<IReadOnlyDictionary<ulong, DashboardPerson>> PeopleAsync(ulong guildId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyDictionary<ulong, DashboardPerson>>(new[] { Member, Admin, Owner, Organizer }.ToDictionary(id => id,
                id => new DashboardPerson(id, "User " + id, null, true, false)));

        public Task<IReadOnlyCollection<ulong>> RankedPeopleAsync(ulong guildId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyCollection<ulong>>([Member, Admin, Owner, Organizer]);

        public Task<IReadOnlyList<VoiceRoom>> VoiceRoomsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<VoiceRoom>>([new VoiceRoom(9_007_199_254_740_993, "Lobby", [Organizer])]);

        public Task<IReadOnlyList<VisibleChannel>> ChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<VisibleChannel>>([new(50, "general", false), new(70, "Lobby", true)]);

        public Task<bool> ChangeRentedRoleAsync(HappyMix.Application.Abstractions.Coins.RoleRental rental, bool give) => Task.FromResult(GivesRoles);

        public bool GivesRoles { get; set; } = true;

        public Task<bool> PostPenaltyAsync(ulong guildId, ulong userId, HappyMix.Application.Coins.CoinPenalty penalty, string reason, ulong by,
            CancellationToken cancellationToken = default) => Task.FromResult(false);

        public Task<HappyMix.Domain.Abstractions.Result> AppealPenaltyAsync(ulong guildId, ulong userId, long entryId, string site, CancellationToken cancellationToken = default) =>
            Task.FromResult(HappyMix.Domain.Abstractions.Result.Failure(new HappyMix.Domain.Abstractions.ErrorDescriptor("Coins.Appeal", "Coins_AppealNotAllowed")));

        /// <summary>Administrators see clips of every channel, the others of channel 50.</summary>
        public Task<IReadOnlyCollection<ulong>?> ClipChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyCollection<ulong>?>(viewerId == Admin ? null : [50]);

        public Task<IReadOnlyList<TextChannel>> ClipPostChannelsAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<TextChannel>>([new TextChannel(50, "general")]);

        public Task<HappyMix.Application.Abstractions.Clips.ClipRepost> PostClipAsync(HappyMix.Application.Abstractions.Clips.OutplayedClip clip, ulong channelId, ulong userId,
            CancellationToken cancellationToken = default) =>
            Task.FromResult(channelId == 50 ? HappyMix.Application.Abstractions.Clips.ClipRepost.Posted : HappyMix.Application.Abstractions.Clips.ClipRepost.NotAllowed);

        public Task<bool> DeleteClipMessageAsync(HappyMix.Application.Abstractions.Clips.OutplayedClip clip, CancellationToken cancellationToken = default) => Task.FromResult(false);

        public bool ScansClips(ulong guildId) => false;

        public void StartClipScan(ulong guildId) { }

        public Task<IReadOnlyList<TextChannel>> VoteChannelsAsync(ulong guildId, ulong viewerId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<TextChannel>>([new TextChannel(900, "votes")]);

        public Task<TextChannel?> GroupVoteChannelAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default) =>
            Task.FromResult<TextChannel?>(new TextChannel(901, "group"));

        public Task<ServerPlaces> PlacesAsync(ulong guildId, CancellationToken cancellationToken = default) =>
            Task.FromResult(new ServerPlaces([new(50, "general")], [new(60, "Captain", "#ff0000", true), new(61, "Above the bot", null, false)], "general"));

        public Task<MemberPresences> PresencesAsync(ulong guildId, CancellationToken cancellationToken = default) => Task.FromResult(new MemberPresences(true,
            new Dictionary<ulong, MemberPresence> { [Member] = new(PresenceState.Online, false), [Admin] = new(PresenceState.Offline, true) }));

        public Task<MemberStatuses> StatusesAsync(ulong guildId, CancellationToken cancellationToken = default) =>
            Task.FromResult(new MemberStatuses(true, new Dictionary<ulong, MemberStatus> { [Member] = new(["Playing: Dota 2"], "Dota 2") }));

        public Task<IReadOnlyList<ServerEmoji>> EmojisAsync(ulong guildId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<ServerEmoji>>([new("<:pog:123>", "pog")]);

        public bool IsEmoji(string? text) => text != "nonsense";

        public Task<TextChannel?> CreateChannelAsync(ulong guildId, string name, CancellationToken cancellationToken = default) =>
            Task.FromResult<TextChannel?>(new(50, name));

        public Task<IReadOnlyCollection<ulong>> RolesAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyCollection<ulong>>([]);

        public Task<IReadOnlyDictionary<ulong, IReadOnlyList<ulong>>> RoleHoldersAsync(ulong guildId, IReadOnlyCollection<ulong> roleIds, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyDictionary<ulong, IReadOnlyList<ulong>>>(roleIds.ToDictionary(role => role, _ => (IReadOnlyList<ulong>)[Member]));

        public Task<bool> SendGroupInviteAsync(ulong guildId, ulong memberId, string groupName, Guid token, CancellationToken cancellationToken = default) => Task.FromResult(true);

        public GroupChannelPosts Posts { get; private set; } = new(false, null, "en", null, false, true, true);
        public int TestMessages { get; private set; }

        public Task<GroupChannelState> GroupPostsAsync(ulong guildId, Guid groupId, CancellationToken cancellationToken = default) =>
            Task.FromResult(new GroupChannelState(Posts, Posts.ChannelId is null ? null : "votes", 15));

        public Task<string?> SaveGroupPostsAsync(ulong guildId, ulong userId, Guid groupId, GroupChannelPosts posts, bool create, CancellationToken cancellationToken = default)
        {
            if (create)
                posts = posts with { Enabled = true, ChannelId = 60 };
            if (posts is { Enabled: true, ChannelId: null })
                return Task.FromResult<string?>("Notifications_ChooseChannel");
            Posts = posts;
            return Task.FromResult<string?>(null);
        }

        public EventChannelPosts? EventPosts { get; private set; }

        public Task<EventChannelState?> EventPostsAsync(ulong guildId, ulong userId, Guid eventId, CancellationToken cancellationToken = default) =>
            Task.FromResult(eventId == Guid.Empty ? null : new EventChannelState(EventPosts is not null, true,
                EventPosts ?? new EventChannelPosts(Posts.Enabled, Posts.ChannelId, Posts.Language, Posts.ReminderMinutes, Posts.Updates), "votes", 15));

        public Task<string?> SaveEventPostsAsync(ulong guildId, ulong userId, Guid eventId, EventChannelPosts? posts, bool create, CancellationToken cancellationToken = default)
        {
            if (posts is { Enabled: true, ChannelId: null } && !create)
                return Task.FromResult<string?>("Notifications_ChooseChannel");
            EventPosts = create ? posts! with { Enabled = true, ChannelId = 60 } : posts;
            return Task.FromResult<string?>(null);
        }

        public Task<string?> TestGroupPostsAsync(ulong guildId, ulong userId, Guid groupId, CancellationToken cancellationToken = default)
        {
            TestMessages++;
            return Task.FromResult<string?>(null);
        }

        public List<ulong> SyncedBuyVotes { get; } = [];

        public Task SyncBuyVotesAsync(ulong userId, CancellationToken cancellationToken = default)
        {
            SyncedBuyVotes.Add(userId);
            return Task.CompletedTask;
        }

        public Task RefreshPollMessageAsync(ulong guildId, Guid pollId, CancellationToken cancellationToken = default)
        {
            RefreshedPolls.Add(pollId);
            return Task.CompletedTask;
        }
    }

    internal sealed class FakeAdministration : IServerAdministration
    {
        public static readonly DateTimeOffset LongAgo = new(2020, 1, 1, 0, 0, 0, TimeSpan.Zero);
        public ServerCensus Census { get; set; } = new([new(Member, LongAgo, false, false), new(Admin, LongAgo, false, true), new(Organizer, DateTimeOffset.UtcNow, false, false), new(9, LongAgo, true, false)],
            [new(50, "general", "text", "Chat", LongAgo, 0, true), new(51, "old", "text", null, LongAgo, 0, false), new(52, "Lobby", "voice", null, LongAgo, 1, false), new(53, "posted", "text", null, LongAgo, 0, false)], true);
        public List<(string What, ulong Admin, ulong[] Ids, int Days)> Removed { get; } = [];
        public List<(ulong User, ulong Admin, NewcomerDecision Decision)> Decisions { get; } = [];

        public Task<ServerCensus> CensusAsync(ulong guildId, CancellationToken cancellationToken = default) => Task.FromResult(Census);

        public Task<IReadOnlyDictionary<ulong, DateTimeOffset>> LastMessagesAsync(ulong guildId, IReadOnlyCollection<ulong> channels, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyDictionary<ulong, DateTimeOffset>>(new Dictionary<ulong, DateTimeOffset> { [51] = LongAgo.AddDays(5), [53] = DateTimeOffset.UtcNow });

        public Task<CleanupResult> KickInactiveAsync(ulong guildId, ulong adminId, IReadOnlyCollection<ulong> members, int idleDays, CancellationToken cancellationToken = default) => Remove("members", adminId, members, idleDays);

        public Task<CleanupResult> DeleteQuietChannelsAsync(ulong guildId, ulong adminId, IReadOnlyCollection<ulong> channels, int idleDays, CancellationToken cancellationToken = default) => Remove("channels", adminId, channels, idleDays);

        public Task<MemberOnDiscord> MemberAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default) =>
            Task.FromResult(new MemberOnDiscord("user" + userId, LongAgo, LongAgo, [new("Captain", "#ff0000")], null, [], "Online", [], false, null, null, false));

        public Task<NewcomerDesk> NewcomerDeskAsync(ulong guildId, CancellationToken cancellationToken = default) =>
            Task.FromResult(new NewcomerDesk(true, true, true, [new(50, "general", false)], new HashSet<ulong>()));

        public Task<NewcomerOutcome> DecideAsync(ulong guildId, ulong userId, ulong adminId, NewcomerDecision decision, CancellationToken cancellationToken = default)
        {
            Decisions.Add((userId, adminId, decision));
            return Task.FromResult(decision == NewcomerDecision.Regular ? NewcomerOutcome.Kept : NewcomerOutcome.Removed);
        }

        public Task<(HappyMix.Application.Abstractions.Activity.TemporaryInvite? Invite, string? Problem)> InviteGuestsAsync(ulong guildId, ulong adminId, ulong channelId, int uses, int hours,
            CancellationToken cancellationToken = default) => Task.FromResult<(HappyMix.Application.Abstractions.Activity.TemporaryInvite?, string?)>((null, "Newcomers_InviteFailed"));

        private Task<CleanupResult> Remove(string what, ulong admin, IReadOnlyCollection<ulong> ids, int days)
        {
            Removed.Add((what, admin, [.. ids], days));
            return Task.FromResult(new CleanupResult(ids.Count, 0));
        }
    }

    internal sealed class FakeJobs : IJobSchedule
    {
        public List<string> Ran { get; } = [];

        public Task<IReadOnlyList<JobState>> ListAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<JobState>>([new("coins", 5, null, DateTimeOffset.UtcNow, false)]);

        public Task<bool> RunAsync(string name, CancellationToken cancellationToken = default)
        {
            Ran.Add(name);
            return Task.FromResult(name == "coins");
        }
    }

    private sealed class CookieJar(HttpMessageHandler inner) : DelegatingHandler(inner)
    {
        private readonly System.Net.CookieContainer cookies = new();

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (cookies.GetCookieHeader(request.RequestUri!) is { Length: > 0 } header)
                request.Headers.Add("Cookie", header);
            var response = await base.SendAsync(request, cancellationToken);
            foreach (string cookie in response.Headers.TryGetValues("Set-Cookie", out var values) ? values : [])
                cookies.SetCookies(request.RequestUri!, cookie);
            return response;
        }
    }

    private sealed class EnglishHost : IApiHost
    {
        public string DefaultTimeZone => "Europe/Kyiv";
        public string Translate(string messageOrKey, params object[] arguments) => string.Join(' ', [messageOrKey, .. arguments]);
        public IReadOnlyList<CommandGroup> Commands(bool administrator) => [new("general", "Basics", [new("help", "Shows the commands", "", [])])];
        public Task<string?> GamePictureAsync(string appId, CancellationToken cancellationToken) => Task.FromResult(appId == "730" ? "https://shared.akamai.steamstatic.com/730.jpg" : null);
    }

    private sealed class NoRoles : IGroupRoleGateway
    {
        public Task<IReadOnlyCollection<ulong>> GetRoleIdsAsync(ulong guildId) => Task.FromResult<IReadOnlyCollection<ulong>>([]);
        public Task<ulong> CreateAsync(ulong guildId, string name) => Task.FromResult(1UL);
        public Task DeleteAsync(ulong guildId, ulong roleId) => Task.CompletedTask;
        public Task ApplyAsync(ulong guildId, ulong? userId, Func<ulong, IReadOnlyCollection<ulong>, GroupRoleDelta> getDelta) => Task.CompletedTask;
    }

    private sealed class EveryoneIsHere : IGuildMemberGateway
    {
        public Task<bool> IsAdministratorAsync(ulong guildId, ulong userId) => Task.FromResult(userId == Admin);
        public Task<bool> IsMemberAsync(ulong guildId, ulong userId) => Task.FromResult(userId != Outsider);
    }

    private sealed class NoEvents : IEventNotifier
    {
        public Task<EventDeliveryOutcome> SendAsync(EventOutboxItem item, CancellationToken cancellationToken) => throw new NotSupportedException();
    }

    private sealed class NoGroups : IGroupNotifier
    {
        public Task NotifyAsync(GroupNotice notice, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    /// <summary>Two series of NAVI in CS2: one tomorrow, one played.</summary>
    internal sealed class FakeEsports : IGuildMatchFeed, IEsportsTeamHistory
    {
        public const long Navi = 3216, Faze = 3212, Coming = 700, Played = 701;

        public bool Down { get; set; }

        private static EsportsMatch Series(long id, string name, string status, DateTimeOffset start, long? winner) => new(id, name, start, status, "Major", "Playoffs",
            [new(Navi, "Natus Vincere", "NAVI"), new(Faze, "FaZe", "FAZE")], [new(Navi, winner is null ? 0 : 2), new(Faze, winner is null ? 0 : 1)],
            winner is null ? [] : [new(1, 1, "finished", true, Navi) { Map = "Mirage", Rounds = [new(Faze, 9), new(Navi, 13)] }], winner, 1,
            StreamUrls: ["https://twitch.tv/major", "javascript:alert(1)"]) { BestOf = 3 };

        private static EsportsMatch Next => Series(Coming, "Semifinal 1: NAVI vs FaZe", "not_started", DateTimeOffset.UtcNow.AddDays(1), null);
        private static EsportsMatch Last => Series(Played, "Quarterfinal 2: NAVI vs FaZe", "finished", DateTimeOffset.UtcNow.AddDays(-1), Navi);

        public Task<EsportsMatchDay> GetMatchesAsync(DateTimeOffset now, string timeZoneId, GuildEsportsPreferences preferences, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<IReadOnlyList<EsportsMatch>> GetWeekAsync(DateOnly weekStart, string timeZoneId, GuildEsportsPreferences preferences, CancellationToken cancellationToken) =>
            Down ? throw new HttpRequestException("no token") : Task.FromResult<IReadOnlyList<EsportsMatch>>([Next, Last]);

        public IReadOnlyList<long> FollowedTeams(Esport game, GuildEsportsPreferences preferences) => game == Esport.CounterStrike2 ? [Navi] : [];

        public Task<EsportsTeamHistory> GetAsync(Esport game, long teamId, int count, CancellationToken cancellationToken) => Down ? throw new HttpRequestException("no token") : Task.FromResult(
            new EsportsTeamHistory(null, [Last], [Next], [new EsportsTournament(1, "Playoffs", "Major", null, null, null, "running", "s", null, null, 2) { HasBracket = true }], true));

        public Task<EsportsBracket?> GetBracketAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken) =>
            Task.FromResult<EsportsBracket?>(new EsportsBracket(tournament, [new(Last, []), new(Next, [(Played, false)])]));

        /// <summary>A Major with a finished group of NAVI and its playoffs, and a cup without followed teams.</summary>
        public Task<IReadOnlyList<(EsportsTournament Tournament, IReadOnlyList<long> Teams)>> GetTournamentsAsync(Esport game, CancellationToken cancellationToken)
        {
            static EsportsTournament Stage(long id, string name, string league, int day) => new(id, name, league, "2026", DateTimeOffset.UtcNow.AddDays(day), null, "running", "s", null, null, 2);
            return Down ? throw new HttpRequestException("no token") : Task.FromResult<IReadOnlyList<(EsportsTournament, IReadOnlyList<long>)>>(
                [(Stage(1, "Playoffs", "Major", -1) with { HasBracket = true }, []), (Stage(2, "Group A", "Major", -5), [Navi, Faze]), (Stage(3, "Group B", "Major", -5), [Faze]), (Stage(4, "Group A", "Cup", -5), [Faze])]);
        }

        public Task<IReadOnlyList<EsportsStanding>> GetStandingsAsync(EsportsTournament tournament, Esport game, CancellationToken cancellationToken) =>
            tournament.Id == 3 ? throw new HttpRequestException("busy") : Task.FromResult(HappyMix.Application.Esports.GroupTable.From([Last, Next]));

        public Task<EsportsMatch?> GetMatchAsync(Esport game, long matchId, CancellationToken cancellationToken) => Task.FromResult<EsportsMatch?>(null);
    }

    /// <summary>The lineup library without the internet: every link works, unless its video is number 404404.</summary>
    internal sealed class FakeListings : HappyMix.Application.Abstractions.Inventory.ICsFloatListings
    {
        public bool Enabled { get; set; }
        public Task<HappyMix.Application.Abstractions.Inventory.ListingLookup> CheapestAsync(string marketHashName, double maxWear, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }

    internal sealed class FakeCsFloat : HappyMix.Application.Abstractions.Inventory.ICsFloatPrices
    {
        public HappyMix.Application.Abstractions.Inventory.CsFloatPriceList? List { get; set; }
        public Task<HappyMix.Application.Abstractions.Inventory.CsFloatPriceList?> GetAsync(CancellationToken cancellationToken) => Task.FromResult(List);
    }

    internal sealed class FakeLibrary(IUtilityStore store) : IUtilityLibrary
    {
        public async Task<(AddOutcome Outcome, UtilityClip? Clip)> AddAsync(ulong guildId, ulong userId, string url, string map, UtilitySide? side, UtilityKind? kind,
            string? landing, string? throwFrom, int? startsAt, CancellationToken ct)
        {
            if (ClipLinks.Parse(url) is not { } link)
                return (AddOutcome.NotAVideo, null);
            if (link.Key == "404404")
                return (AddOutcome.Dead, null);
            var clip = new UtilityClip(Guid.NewGuid(), guildId, link.Provider, link.Key, link.Url, UtilityMaps.IdFor(map), side, kind, landing, throwFrom, null, null, userId, DateTimeOffset.UtcNow) { StartsAt = startsAt };
            return await store.AddAsync(clip, ct) ? (AddOutcome.Added, clip) : (AddOutcome.Duplicate, null);
        }

        public Task<bool> UpdateAsync(ulong guildId, ulong userId, Guid id, string map, UtilitySide? side, UtilityKind? kind, string? landing, string? throwFrom, int? startsAt, CancellationToken ct) =>
            store.UpdateAsync(guildId, id, UtilityMaps.IdFor(map), side!.Value, kind!.Value, landing!, throwFrom, startsAt, userId, ct);

        public async Task<AddOutcome> AddToAsync(UtilityClip clip, ulong userId, string map, UtilitySide? side, UtilityKind? kind, string? landing, string? throwFrom, int? startsAt, CancellationToken ct) =>
            await store.AddAsync(clip.Another(UtilityMaps.IdFor(map), side!.Value, kind!.Value, landing!, throwFrom, startsAt, userId), ct) ? AddOutcome.Added : AddOutcome.Duplicate;

        public async Task<IReadOnlyDictionary<ulong, string>> ChannelsAsync(ulong guildId, CancellationToken ct) =>
            (await store.ChannelsAsync(guildId, ct)).ToDictionary(channel => channel.ChannelId, channel => channel.Map);

        public Task SetChannelsAsync(ulong guildId, IReadOnlyCollection<UtilityChannel> channels, CancellationToken ct) => store.SetChannelsAsync(guildId, channels, ct);
        public UtilityScanReport? ScanFor(ulong guildId) => null;
        public async Task<bool> StartScanAsync(ulong guildId, ulong userId, CancellationToken ct) => (await ChannelsAsync(guildId, ct)).Count > 0;
    }

    /// <summary>STRATZ and OpenDota with two heroes, and Steam with a Phasmophobia patch newer than any check.</summary>
    internal sealed class FakeCombos : IHeroComboPublisher
    {
        public List<HeroComboPost> Posts { get; } = [];
        public ComboPosted Answer { get; set; }

        public Task<ComboPosted> PublishAsync(HeroComboPost post, CancellationToken cancellationToken)
        {
            Posts.Add(post);
            return Task.FromResult(Answer);
        }
    }

    internal sealed class FakeProfiles : IProfilePublisher
    {
        public List<ProfilePost> Posts { get; } = [];
        public ProfilePosted Answer { get; set; }

        public Task<ProfilePosted> PublishAsync(ProfilePost post, CancellationToken cancellationToken)
        {
            Posts.Add(post);
            return Task.FromResult(Answer);
        }
    }

    internal sealed class FakeFaceit : IFaceitPublisher
    {
        public List<FaceitMapsPost> Posts { get; } = [];

        public Task<FaceitPosted> PublishAsync(FaceitMapsPost post, CancellationToken cancellationToken)
        {
            Posts.Add(post);
            return Task.FromResult(FaceitPosted.Posted);
        }
    }

    internal sealed class FakeMeta : IDotaMetaSource, IHeroMetaSource, HappyMix.Application.Phasmophobia.IGamePatches
    {
        public int PairsAsked { get; private set; }

        public Task<StatsFetch<HeroPairs>> GetHeroPairsAsync(MetaRank rank, CancellationToken cancellationToken)
        {
            PairsAsked++;
            return Task.FromResult(Down ? new StatsFetch<HeroPairs>(StatsStatus.Error, null, "STRATZ is down.")
                : new StatsFetch<HeroPairs>(StatsStatus.Ok, new HeroPairs(DateTimeOffset.UtcNow.AddDays(-9), DateTimeOffset.UtcNow,
                    [new PairHero(41, "Faceless Void", null, [900, 0, 100, 0, 0]), new PairHero(74, "Invoker", null, [0, 800, 0, 200, 0]), new PairHero(26, "Lion", null, [0, 0, 0, 500, 500])],
                    [new HeroPair(41, 74, 2000, 1160, 10, 5, 5), new HeroPair(26, 41, 2000, 1000, 1000, 500, 300), new HeroPair(26, 74, 2000, 980, 0, 0, 0)])));
        }

        public bool Enabled { get; set; } = true;
        public bool Down { get; set; }

        public Task<StatsFetch<DotaMeta>> GetMetaAsync(CancellationToken cancellationToken) => Task.FromResult(new StatsFetch<DotaMeta>(StatsStatus.Ok,
            new DotaMeta(DateTimeOffset.UtcNow, new Dictionary<DotaLane, IReadOnlyList<MetaHero>> { [DotaLane.Mid] = [new MetaHero(11, "Shadow Fiend", null, 1000, 540)] })));

        public Task<StatsFetch<HeroMeta>> GetHeroMetaAsync(MetaFilter filter, CancellationToken cancellationToken) => Task.FromResult(Down ? new StatsFetch<HeroMeta>(StatsStatus.Error, null, "STRATZ is down.")
            : new StatsFetch<HeroMeta>(StatsStatus.Ok, new HeroMeta(filter, "7.41", DateTimeOffset.UtcNow.AddDays(-9), DateTimeOffset.UtcNow, 10_000,
                [new RankedHero(1, "Anti-Mage", null, 100, 60, 0.4), new RankedHero(53, "Nature's Prophet", null, 9_000, 4_860, 12)])));

        public Task<HappyMix.Application.Phasmophobia.GamePatch?> LatestAsync(CancellationToken ct = default) =>
            Task.FromResult<HappyMix.Application.Phasmophobia.GamePatch?>(new("Patch v9.9", "9.9", DateTimeOffset.UtcNow, "https://steam.test/patch"));
    }

    /// <summary>Discord channels and roles of game news, and Steam with one post of each kind.</summary>
    internal sealed class FakeNews : HappyMix.Application.Abstractions.News.IGameNewsGateway
    {
        public List<string> Done { get; } = [];
        public bool Down { get; set; }

        public Task<(ulong ChannelId, ulong RoleId)> CreateAsync(ulong guildId, ulong ownerId, uint appId, string name, CancellationToken ct)
        {
            Done.Add("create " + name);
            return Task.FromResult((50UL, 60UL));
        }

        public Task DeleteAsync(ulong guildId, ulong channelId, ulong roleId, CancellationToken ct)
        {
            Done.Add("delete");
            return Task.CompletedTask;
        }

        public Task SetRoleAsync(ulong guildId, ulong userId, ulong roleId, bool add, CancellationToken ct)
        {
            Done.Add($"{(add ? "give" : "take")} {userId}");
            return Task.CompletedTask;
        }

        public Task<IReadOnlyList<HappyMix.Application.Abstractions.News.GameNewsPost>> ReadPostsAsync(uint appId, long since, CancellationToken ct) => Down
            ? throw new HappyMix.Application.Abstractions.News.GameNewsException("down")
            : Task.FromResult<IReadOnlyList<HappyMix.Application.Abstractions.News.GameNewsPost>>([
                new("1", HappyMix.Application.Abstractions.News.GameNewsSources.PatchNotes, "Patch 1", "https://steam.example/1", DateTimeOffset.UtcNow.AddDays(-2), "Steam"),
                new("2", HappyMix.Application.Abstractions.News.GameNewsSources.Press, "Review", "https://press.example/2", DateTimeOffset.UtcNow.AddDays(-1), "PC Gamer"),
                new("3", HappyMix.Application.Abstractions.News.GameNewsSources.PatchNotes, "Odd", "javascript:alert(1)", DateTimeOffset.UtcNow, "Steam")]);
    }

    /// <summary>One team, so tests never ask the real provider.</summary>
    private sealed class Teams : IEsportsTeamDirectory
    {
        private static readonly EsportsTeam Navi = new(3216, "Natus Vincere", "NAVI", "UA", null);

        public Task<IReadOnlyList<EsportsTeam>> SearchAsync(HappyMix.Domain.Esports.Esport game, string query, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<EsportsTeam>>([Navi]);

        public Task<IReadOnlyList<EsportsTeam>> GetAsync(IReadOnlyCollection<long> ids, CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<EsportsTeam>>(ids.Contains(Navi.Id) ? [Navi] : []);
    }
}
