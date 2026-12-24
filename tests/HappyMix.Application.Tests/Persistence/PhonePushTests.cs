using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Dashboard;
using HappyMix.Application.Abstractions.Events;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Notifications;
using HappyMix.Application.Abstractions.Parcels;
using HappyMix.Application.Abstractions.Profiles;
using HappyMix.Application.Abstractions.Quiet;
using HappyMix.Application.Tests.Api;
using HappyMix.Bot.Services;
using HappyMix.Bot.Web;
using MediatR;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Persistence;

/// <summary>Notices on phones: who gets them, in which words, and what Firebase is sent.</summary>
public sealed class PhonePushTests
{
    // Not ApiFixture.Member: its id 1 is NoticeAudience.Admins. Real Discord ids are never that small.
    private const ulong Server = ApiFixture.Server, Member = ApiFixture.Organizer, Admin = ApiFixture.Admin, Outsider = ApiFixture.Outsider;

    [Fact]
    public async Task ANoticeGoesToThePersonsPhonesInTheirLanguage()
    {
        using var test = await SetUp.CreateAsync();
        await test.AddPhoneAsync(Member, "one", "uk");
        await test.AddPhoneAsync(Member, "two", "en");
        await test.AddPhoneAsync(Admin, "three", "en");

        await test.Pushes.DeliverAsync(new(Server, Member, "EventInvite", ["Movie", "2026-12-24"], "/events/100/7"), default);

        Assert.Equal(["one", "two"], test.Google.Sent.Select(message => message.GetProperty("token").GetString()).Order());
        var ukrainian = test.Google.Sent.Single(message => message.GetProperty("token").GetString() == "one");
        var data = ukrainian.GetProperty("data");
        Assert.Equal("Test server", data.GetProperty("title").GetString());
        Assert.Contains("Movie", data.GetProperty("message").GetString(), StringComparison.Ordinal);
        Assert.Contains("24 грудня", data.GetProperty("message").GetString(), StringComparison.Ordinal);
        Assert.Equal("events", data.GetProperty("channelId").GetString());
        Assert.Equal("""{"guildId":"100","url":"/events/100/7"}""", data.GetProperty("body").GetString());
        // One access token serves both, and the request for it is signed with the account's key.
        var claims = Assert.Single(test.Google.Claims);
        Assert.Equal("bot@example.iam.gserviceaccount.com", claims.GetProperty("iss").GetString());
        Assert.Equal("https://oauth2.googleapis.com/token", claims.GetProperty("aud").GetString());
    }

    [Fact]
    public async Task EveryonesAndAdminsNoticesReachOnlyThoseWhoMaySeeThem()
    {
        using var test = await SetUp.CreateAsync();
        await test.AddPhoneAsync(Member, "member", "en");
        await test.AddPhoneAsync(Admin, "admin", "en");
        await test.AddPhoneAsync(Outsider, "outsider", "en");

        await test.Pushes.DeliverAsync(new(Server, NoticeAudience.Everyone, "PollStarted", ["Map?"], null, [Admin]), default);
        await test.Pushes.DeliverAsync(new(Server, NoticeAudience.Admins, "NewcomerJoined", ["Anna"], null), default);

        Assert.Equal(["member New vote: Map?", "admin Anna joined the server and waits in the queue"],
            test.Google.Sent.Select(message => $"{message.GetProperty("token").GetString()} {message.GetProperty("data").GetProperty("message").GetString()}"));
    }

    [Fact]
    public async Task NothingIsSentDuringDoNotDisturb()
    {
        using var test = await SetUp.CreateAsync();
        await test.AddPhoneAsync(Member, "phone", "en");
        var now = DateTimeOffset.UtcNow;
        await test.Services.GetRequiredService<IQuietStore>().AddDatesAsync(Member, [new QuietDates(Guid.NewGuid(), now.AddHours(-1), now.AddHours(1))]);

        await test.Pushes.DeliverAsync(new(Server, Member, "PollEnded", ["Map?"], null), default);
        Assert.Empty(test.Google.Sent);
    }

    [Fact]
    public async Task APhoneThatFirebaseNoLongerKnowsIsForgotten()
    {
        using var test = await SetUp.CreateAsync();
        await test.AddPhoneAsync(Member, "gone", "en");
        await test.AddPhoneAsync(Member, "here", "en");
        test.Google.Unknown = "gone";

        await test.Pushes.DeliverAsync(new(Server, Member, "PollEnded", ["Map?"], null), default);
        Assert.Equal("here", Assert.Single(await test.Phones.ListAsync(Member, DateTimeOffset.UnixEpoch)).Address);
    }

    [Fact]
    public async Task AParcelNoticeSaysWhomDiscordTells()
    {
        await using var told = await Told.CreateAsync();
        var notifier = ActivatorUtilities.CreateInstance<DiscordParcelNotifier>(told.Services);
        // Discord isn't connected, so nobody was told there.
        await notifier.TellAsync(new(Member, Server, ParcelMessage.Ready, null, Dm: true, Bell: true), default);
        Assert.Null(Assert.Single(told.Phones.Sent).Told);
    }

    [Theory]
    [InlineData(false)] // Discord didn't take the message, so the phone tells.
    [InlineData(true)]  // The message waits for do-not-disturb to end.
    public async Task AGroupNoticeSaysWhomDiscordTells(bool quiet)
    {
        await using var told = await Told.CreateAsync();
        var now = DateTimeOffset.UtcNow;
        if (quiet)
            await told.Services.GetRequiredService<IQuietStore>().AddDatesAsync(Member, [new QuietDates(Guid.NewGuid(), now.AddHours(-1), now.AddHours(1))]);
        var notifier = ActivatorUtilities.CreateInstance<NoticingGroupNotifier>(told.Services, ActivatorUtilities.CreateInstance<DiscordGroupNotifier>(told.Services));
        await notifier.NotifyAsync(new(GroupNoticeKind.JoinApproved, Server, Guid.NewGuid(), "Chess", Member, Admin), default);
        Assert.Equal(1, await told.BellAsync());
        Assert.Equal(quiet ? [Member] : null, Assert.Single(told.Phones.Sent).Told);
    }

    [Fact]
    public async Task AnEventMessageThatDiscordWillStillGetCountsAsTold()
    {
        await using var told = await Told.CreateAsync();
        var now = DateTimeOffset.UtcNow;
        var item = new GuildEvent(Guid.NewGuid(), Server, Admin, null, "Movie", null, "UTC", new(2026, 12, 24), new(20, 0), 60, EventRecurrence.Once, [], null, now, null);
        var occurrence = new EventOccurrence(item.Id, item.StartDate, now.AddDays(1), now.AddDays(1).AddHours(1), OccurrenceStatus.Pending, null, null);
        var notifier = ActivatorUtilities.CreateInstance<NoticingEventNotifier>(told.Services, ActivatorUtilities.CreateInstance<DiscordEventNotifier>(told.Services));
        Assert.Equal(EventDeliveryOutcome.RetryLater, await notifier.SendAsync(new(item, occurrence, Member, EventNotificationKind.Invite, 0), default));
        Assert.Equal(1, await told.BellAsync());
        Assert.Equal([Member], Assert.Single(told.Phones.Sent).Told);
    }

    /// <summary>The bot's own notifiers with a Discord that isn't connected, so no message can be sent.</summary>
    private sealed class Told : IAsyncDisposable
    {
        private ApiFixture database = null!;
        private readonly DiscordSocketClient discord = new();
        private ServiceProvider services = null!;

        public SentPushes Phones { get; } = new();
        public IServiceProvider Services => services;

        public static async Task<Told> CreateAsync()
        {
            var told = new Told { database = await ApiFixture.CreateAsync() };
            var stores = told.database.Services;
            told.services = new ServiceCollection().AddLogging().AddOptions().Configure<CommunityDefaults>(_ => { })
                .AddSingleton<IConfiguration>(new ConfigurationBuilder().Build()).AddSingleton(TimeProvider.System).AddSingleton(told.discord)
                .AddSingleton(stores.GetRequiredService<ISender>()).AddSingleton(stores.GetRequiredService<IQuietStore>())
                .AddSingleton(stores.GetRequiredService<IParcelStore>()).AddSingleton(stores.GetRequiredService<IDashboardNoticeStore>())
                .AddSingleton<IPhonePushes>(told.Phones).AddSingleton<LiveHub>().AddSingleton<DashboardNotices>().BuildServiceProvider();
            return told;
        }

        public async Task<int> BellAsync() => (await database.Services.GetRequiredService<IDashboardNoticeStore>().InboxAsync(Server, Member, false, 10)).Notices.Count;

        public async ValueTask DisposeAsync()
        {
            await services.DisposeAsync();
            await discord.DisposeAsync();
            await database.DisposeAsync();
        }
    }

    private sealed class SentPushes : IPhonePushes
    {
        public List<PhonePush> Sent { get; } = [];
        public bool Available => true;
        public void Send(PhonePush push) => Sent.Add(push);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("not a key")]
    [InlineData("{\"project_id\":\"p\"}")]
    public async Task WithoutAWorkingKeyNotificationsAreOff(string? key)
    {
        using var test = await SetUp.CreateAsync(key);
        Assert.False(test.Pushes.Available);
    }

    [Fact]
    public async Task PeopleChooseWhatComes()
    {
        using var test = await SetUp.CreateAsync();
        await test.AddPhoneAsync(Member, "member", "en");
        await test.AddPhoneAsync(Admin, "admin", "en");
        async Task<string> SendAsync()
        {
            test.Google.Sent.Clear();
            await test.Pushes.DeliverAsync(new(Server, Member, "EventInvite", ["Told", "2026-12-24"], null, Told: [Member]), default);
            await test.Pushes.DeliverAsync(new(Server, Member, "EventInvite", ["Untold", "2026-12-24"], null), default);
            await test.Pushes.DeliverAsync(new(Server, Member, "ParcelMoving", ["Keyboard", "Kyiv"], null), default);
            await test.Pushes.DeliverAsync(new(Server, Member, "PollEnded", ["Map?"], null), default);
            return string.Join(' ', test.Google.Sent.Select(message => message.GetProperty("data").GetProperty("message").GetString()!)
                .Select(text => "Untold Told Keyboard Map?".Split(' ').First(word => text.Contains(word, StringComparison.Ordinal))));
        }

        Assert.Equal("Untold Map?", await SendAsync());
        await test.Phones.SaveChoicesAsync(Member, new([PushKind.Events, PushKind.Parcels], true));
        Assert.Equal("Told Untold Keyboard", await SendAsync());
        await test.Phones.SaveChoicesAsync(Member, new([], true));
        Assert.Equal("", await SendAsync());
        Assert.Equal(PushChoices.Default.Kinds, (await test.Phones.GetChoicesAsync(Admin)).Kinds);
    }

    [Theory]
    [InlineData("EventReminder", PushKind.Events)]
    [InlineData("StreakReminder", PushKind.Events)]
    [InlineData("PollEnded", PushKind.Votes)]
    [InlineData("AppealVote", PushKind.Votes)]
    [InlineData("AppealUpheld", PushKind.Coins)]
    [InlineData("GroupJoinRequested", PushKind.Groups)]
    [InlineData("EpisodeOut", PushKind.Groups)]
    [InlineData("TitleWonCoins", PushKind.Coins)]
    [InlineData("ClipReposted", PushKind.Clips)]
    [InlineData("BirthdayToday", PushKind.Birthdays)]
    [InlineData("MatchStarted", PushKind.Matches)]
    [InlineData("ParcelReady", PushKind.Parcels)]
    [InlineData("ParcelKeyStopped", PushKind.Other)]
    [InlineData("NewcomerJoined", PushKind.Admin)]
    [InlineData("PriceAlert", PushKind.Other)]
    public void EachNoticeHasItsKind(string notice, PushKind kind) => Assert.Equal(kind, PushChoices.KindOf(notice));

    private sealed class SetUp : IDisposable
    {
        private SqliteTestDatabase database = null!;
        private ServiceProvider services = null!;

        public FakeGoogle Google { get; private init; } = null!;
        public PhonePushes Pushes => services.GetRequiredService<PhonePushes>();
        public IPhonePushStore Phones => database.Services.GetRequiredService<IPhonePushStore>();
        public IServiceProvider Services => database.Services;

        public static Task<SetUp> CreateAsync()
        {
            using var rsa = RSA.Create(2048);
            string json = JsonSerializer.Serialize(new { project_id = "happy", client_email = "bot@example.iam.gserviceaccount.com", private_key = rsa.ExportPkcs8PrivateKeyPem() });
            return CreateAsync(Convert.ToBase64String(Encoding.UTF8.GetBytes(json)), rsa.ExportRSAPublicKey());
        }

        public static async Task<SetUp> CreateAsync(string? key, byte[]? publicKey = null)
        {
            var google = new FakeGoogle(publicKey);
            var test = new SetUp { Google = google, database = await SqliteTestDatabase.CreateAsync() };
            var stores = test.database.Services;
            test.services = new ServiceCollection().AddLogging()
                .AddSingleton<IConfiguration>(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Firebase:ServiceAccount"] = key }).Build())
                .AddSingleton<IHttpClientFactory>(google).AddSingleton(TimeProvider.System)
                .AddSingleton(stores.GetRequiredService<IPhonePushStore>()).AddSingleton(stores.GetRequiredService<IQuietStore>())
                .AddSingleton<IDashboardDiscord>(new ApiFixture.FakeDiscord()).AddDashboardText()
                .AddSingleton<FirebaseMessaging>().AddSingleton<PhonePushes>().BuildServiceProvider();
            return test;
        }

        public async Task AddPhoneAsync(ulong user, string address, string language)
        {
            var now = DateTimeOffset.UtcNow;
            await database.Services.GetRequiredService<IPhoneSignInStore>().AddAsync(new PhoneSignIn("key-" + address, user, now, now), DateTimeOffset.UnixEpoch);
            await Phones.SetAsync("key-" + address, address, language);
        }

        public void Dispose()
        {
            services.Dispose();
            Google.Dispose();
            database.Dispose();
        }
    }

    private sealed class FakeGoogle(byte[]? publicKey) : HttpMessageHandler, IHttpClientFactory
    {
        public List<JsonElement> Sent { get; } = [];
        public List<JsonElement> Claims { get; } = [];
        public string? Unknown { get; set; }

        public HttpClient CreateClient(string name) => new(this, false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            string body = await request.Content!.ReadAsStringAsync(cancellationToken);
            if (request.RequestUri!.Host == "oauth2.googleapis.com")
            {
                string[] parts = QueryHelpers.ParseQuery(body)["assertion"].ToString().Split('.');
                using var rsa = RSA.Create();
                rsa.ImportRSAPublicKey(publicKey, out _);
                Assert.True(rsa.VerifyData(Encoding.ASCII.GetBytes(parts[0] + "." + parts[1]), WebEncoders.Base64UrlDecode(parts[2]), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1));
                Claims.Add(JsonSerializer.Deserialize<JsonElement>(WebEncoders.Base64UrlDecode(parts[1])));
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"access_token":"access","expires_in":3599}""") };
            }
            Assert.Equal("https://fcm.googleapis.com/v1/projects/happy/messages:send", request.RequestUri.ToString());
            Assert.Equal("Bearer access", request.Headers.Authorization!.ToString());
            var message = JsonSerializer.Deserialize<JsonElement>(body).GetProperty("message");
            if (message.GetProperty("token").GetString() == Unknown)
                return new HttpResponseMessage(HttpStatusCode.NotFound) { Content = new StringContent("""{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}""") };
            Sent.Add(message);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}") };
        }
    }
}
