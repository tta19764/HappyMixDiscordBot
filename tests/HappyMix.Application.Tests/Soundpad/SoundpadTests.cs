using HappyMix.Application;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Soundpad;
using HappyMix.Application.Tests.Persistence;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace HappyMix.Application.Tests.Soundpad;

public sealed class SoundpadTests
{
    private const ulong Guild = 1, Ann = 10, Bob = 11, Admin = 12, Room = 500, Other = 501;

    [Fact]
    public async Task APlayIsPaidQueuedAndThenWaitsForTheCooldownAndTheServerLimit()
    {
        using var fixture = await Fixture.CreateAsync(new SoundpadSettings(Guild, Enabled: true, CooldownSeconds: 10, MaxPerMinute: 2));
        var sound = await fixture.AddSoundAsync("Airhorn", price: 15);
        await fixture.GiveAsync(Ann, 100);
        await fixture.GiveAsync(Bob, 100);
        fixture.Voice.BotIn = Room;
        fixture.Voice.In[Ann] = Room;
        fixture.Voice.In[Bob] = Room;

        var played = await fixture.Sender.Send(new PlaySoundCommand(Guild, Ann, sound.Id, false));
        Assert.True(played.IsSuccess);
        Assert.Equal(85, played.Value);
        Assert.Equal(85, await fixture.Coins.BalanceAsync(Guild, Ann));
        Assert.Equal("Airhorn", Assert.Single(fixture.Voice.Queue).Name);
        Assert.Equal(SoundpadRules.CoinKind, Assert.Single(await fixture.Coins.HistoryAsync(Guild, Ann, SoundpadRules.CoinKind, 10)).Kind);

        Assert.Equal("Soundpad.Cooldown", (await fixture.Sender.Send(new PlaySoundCommand(Guild, Ann, sound.Id, false))).Error.Code);
        fixture.Clock.Advance(TimeSpan.FromSeconds(11));
        Assert.True((await fixture.Sender.Send(new PlaySoundCommand(Guild, Bob, sound.Id, false))).IsSuccess);
        // Two sounds this minute already: the server limit.
        Assert.Equal("Soundpad.TooMany", (await fixture.Sender.Send(new PlaySoundCommand(Guild, Ann, sound.Id, false))).Error.Code);
        Assert.Equal(2, (await fixture.Store.SoundAsync(Guild, sound.Id))!.Plays);
    }

    [Fact]
    public async Task AFullQueueGivesTheCoinsBackAndTheDecliningPlayIsMarked()
    {
        using var fixture = await Fixture.CreateAsync(new SoundpadSettings(Guild, Enabled: true, CooldownSeconds: 0, QueueSize: 1));
        var sound = await fixture.AddSoundAsync("Drum", price: 5);
        await fixture.GiveAsync(Ann, 20);
        fixture.Voice.BotIn = Room;
        fixture.Voice.In[Ann] = Room;

        Assert.True((await fixture.Sender.Send(new PlaySoundCommand(Guild, Ann, sound.Id, false))).IsSuccess);
        Assert.Equal("Soundpad.QueueFull", (await fixture.Sender.Send(new PlaySoundCommand(Guild, Ann, sound.Id, false))).Error.Code);
        Assert.Equal(15, await fixture.Coins.BalanceAsync(Guild, Ann));
        var plays = await fixture.Store.PlaysAsync(Guild, Ann, fixture.Clock.UtcNow.AddMinutes(-1), 10);
        Assert.Equal([false, true], plays.Select(play => play.Played));

        // A sound the player couldn't play is paid back the same way.
        await fixture.Sender.Send(new RefundSoundCommand(Guild, fixture.Voice.Queue[0]));
        Assert.Equal(20, await fixture.Coins.BalanceAsync(Guild, Ann));
    }

    [Fact]
    public async Task BannedMembersCantPlayOrCallUntilAllowedAgain()
    {
        using var fixture = await Fixture.CreateAsync(new SoundpadSettings(Guild, Enabled: true));
        var sound = await fixture.AddSoundAsync("Free one", price: 0);
        fixture.Voice.BotIn = Room;
        fixture.Voice.In[Ann] = Room;
        await fixture.Sender.Send(new BanFromSoundpadCommand(Guild, Ann, Admin, "  spam  "));

        Assert.Equal("Soundpad.Banned", (await fixture.Sender.Send(new PlaySoundCommand(Guild, Ann, sound.Id, false))).Error.Code);
        Assert.Equal("Soundpad.Banned", (await fixture.Sender.Send(new CallSoundpadBotCommand(Guild, Ann, false))).Error.Code);
        var overview = (await fixture.Sender.Send(new GetSoundpadQuery(Guild, Ann))).Value;
        Assert.Equal("spam", overview.Ban!.Reason);

        await fixture.Sender.Send(new UnbanFromSoundpadCommand(Guild, Ann));
        Assert.True((await fixture.Sender.Send(new PlaySoundCommand(Guild, Ann, sound.Id, false))).IsSuccess);
    }

    [Fact]
    public async Task PlayingNeedsTheBotsChannelUnlessTheServerAllowsItAndAdminsCanPlayFree()
    {
        using var fixture = await Fixture.CreateAsync(new SoundpadSettings(Guild, Enabled: true, CooldownSeconds: 0, AdminsPlayFree: true));
        var sound = await fixture.AddSoundAsync("Bell", price: 50);
        Assert.Equal("Soundpad.NotConnected", (await fixture.Sender.Send(new PlaySoundCommand(Guild, Admin, sound.Id, true))).Error.Code);
        fixture.Voice.BotIn = Room;
        fixture.Voice.In[Admin] = Other;
        Assert.Equal("Soundpad.NotWithBot", (await fixture.Sender.Send(new PlaySoundCommand(Guild, Admin, sound.Id, true))).Error.Code);

        await fixture.Store.SaveSettingsAsync(new SoundpadSettings(Guild, Enabled: true, CooldownSeconds: 0, AdminsPlayFree: true, MustBeInChannel: false));
        Assert.True((await fixture.Sender.Send(new PlaySoundCommand(Guild, Admin, sound.Id, true))).IsSuccess); // free, from another channel
        Assert.Equal("Soundpad.TooPoor", (await fixture.Sender.Send(new PlaySoundCommand(Guild, Bob, sound.Id, false))).Error.Code);
    }

    [Fact]
    public async Task CallingChecksWhoMayAndChargesOnlyWhenTheBotGotIn()
    {
        using var fixture = await Fixture.CreateAsync(new SoundpadSettings(Guild, Enabled: true, WhoCanCall: SoundpadCallers.Admins, CallPrice: 30));
        await fixture.GiveAsync(Ann, 100);
        Assert.Equal("Soundpad.NotInVoice", (await fixture.Sender.Send(new CallSoundpadBotCommand(Guild, Admin, true))).Error.Code);
        fixture.Voice.In[Ann] = Room;
        Assert.Equal("Soundpad.AdminsOnly", (await fixture.Sender.Send(new CallSoundpadBotCommand(Guild, Ann, false))).Error.Code);

        await fixture.Store.SaveSettingsAsync(new SoundpadSettings(Guild, Enabled: true, CallPrice: 30, StayInChannel: true));
        fixture.Voice.JoinFails = true;
        Assert.Equal("Soundpad.CantJoin", (await fixture.Sender.Send(new CallSoundpadBotCommand(Guild, Ann, false))).Error.Code);
        Assert.Equal(100, await fixture.Coins.BalanceAsync(Guild, Ann)); // given back

        fixture.Voice.JoinFails = false;
        Assert.True((await fixture.Sender.Send(new CallSoundpadBotCommand(Guild, Ann, false))).IsSuccess);
        Assert.Equal(70, await fixture.Coins.BalanceAsync(Guild, Ann));
        Assert.Equal(Room, (await fixture.Store.GetSettingsAsync(Guild)).LastChannelId); // to come back after a restart
        Assert.Single(await fixture.Store.ListStayingAsync());

        // The bot is with Ann; Bob, elsewhere, can't take it away while she listens.
        fixture.Voice.In[Bob] = Other;
        fixture.Voice.People[Room] = 1;
        Assert.Equal("Soundpad.Busy", (await fixture.Sender.Send(new CallSoundpadBotCommand(Guild, Bob, false))).Error.Code);
        Assert.Equal("Soundpad.NotYou", (await fixture.Sender.Send(new SendSoundpadBotAwayCommand(Guild, Bob, false))).Error.Code);
        Assert.True((await fixture.Sender.Send(new SendSoundpadBotAwayCommand(Guild, Ann, false))).IsSuccess);
        Assert.Null(fixture.Voice.BotIn);
        Assert.Equal(0UL, (await fixture.Store.GetSettingsAsync(Guild)).LastChannelId);
    }

    [Fact]
    public async Task SettingsAreKeptInRangeAndSoundsAreConvertedAndNamed()
    {
        using var fixture = await Fixture.CreateAsync(new SoundpadSettings(Guild));
        var saved = (await fixture.Sender.Send(new SaveSoundpadSettingsCommand(new SoundpadSettings(Guild, true, "nobody", -5, IdleMinutes: 0,
            CooldownSeconds: 99999, MaxSeconds: 500, QueueSize: 0, Volume: 1000)))).Value;
        Assert.Equal((SoundpadCallers.Everyone, 0, 1, SoundpadRules.MaxCooldownSeconds, SoundpadRules.MaxClipSeconds, 1, SoundpadRules.MaxVolume),
            (saved.WhoCanCall, saved.CallPrice, saved.IdleMinutes, saved.CooldownSeconds, saved.MaxSeconds, saved.QueueSize, saved.Volume));
        Assert.Equal(saved, await fixture.Store.GetSettingsAsync(Guild));

        Assert.Equal("Soundpad.NoName", (await fixture.Sender.Send(new AddSoundCommand(Guild, "   ", 1, 100, [1], Admin))).Error.Code);
        Assert.Equal("Soundpad.NotAudio", (await fixture.Sender.Send(new AddSoundCommand(Guild, "Bad", 1, 100, [0], Admin))).Error.Code);
        var added = (await fixture.Sender.Send(new AddSoundCommand(Guild, "  Big   laugh ", 7, 120, [1, 2, 3], Admin))).Value;
        Assert.Equal(("Big laugh", 7, 120, 1500), (added.Name, added.Price, added.Volume, added.DurationMs));
        Assert.Equal(SoundpadRules.MaxClipSeconds, fixture.Codec.LastMaxSeconds);
        Assert.Equal(new byte[] { 9, 1, 2, 3 }, await fixture.Store.AudioAsync(Guild, added.Id));

        var changed = (await fixture.Sender.Send(new UpdateSoundCommand(Guild, added.Id, "Laugh", 9, 80, false))).Value;
        Assert.False(changed.Enabled);
        Assert.Empty((await fixture.Sender.Send(new GetSoundpadQuery(Guild, Ann))).Value.Sounds); // turned-off sounds aren't shown to members
        await fixture.Sender.Send(new DeleteSoundCommand(Guild, added.Id));
        Assert.Empty(await fixture.Store.SoundsAsync(Guild));
    }

    [Fact]
    public async Task SoundsKeepAPictureAndAnEmojiThatCanBeChangedOrRemoved()
    {
        using var fixture = await Fixture.CreateAsync(new SoundpadSettings(Guild));
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 1, 2, 3];
        Assert.Equal("Soundpad.BadPicture", (await fixture.Sender.Send(new AddSoundCommand(Guild, "Horn", 1, 100, [1], Admin, Picture: [1, 2, 3]))).Error.Code);
        var added = (await fixture.Sender.Send(new AddSoundCommand(Guild, "Horn", 1, 100, [1], Admin, " <:horn:123> ", png))).Value;
        Assert.Equal(("<:horn:123>", true), (added.Emoji, added.HasPicture));
        var stored = (await fixture.Store.PictureAsync(Guild, added.Id))!;
        Assert.Equal("image/png", stored.ContentType);
        Assert.Equal(png, stored.Data);

        // Saving without a new picture keeps the old one; the remove box drops it.
        var kept = (await fixture.Sender.Send(new UpdateSoundCommand(Guild, added.Id, "Horn", 1, 100, true, ""))).Value;
        Assert.Equal((null as string, true), (kept.Emoji, (await fixture.Store.SoundAsync(Guild, added.Id))!.HasPicture));
        await fixture.Sender.Send(new UpdateSoundCommand(Guild, added.Id, "Horn", 1, 100, true, RemovePicture: true));
        Assert.Null(await fixture.Store.PictureAsync(Guild, added.Id));
        Assert.False((await fixture.Store.SoundAsync(Guild, added.Id))!.HasPicture);
    }

    [Fact]
    public async Task ACutIsPassedToTheConverterAndCanShortenASavedSound()
    {
        using var fixture = await Fixture.CreateAsync(new SoundpadSettings(Guild, MaxSeconds: 10));
        var added = (await fixture.Sender.Send(new AddSoundCommand(Guild, "Horn", 1, 100, [1], Admin, Cut: SoundCut.From(3000, 8000)))).Value;
        Assert.Equal(new SoundCut(3000, 8000), fixture.Codec.LastCut);
        Assert.Null(SoundCut.From(0, 0));
        Assert.Equal(new SoundCut(500, 0), SoundCut.From(500, 400));

        // Keeping the whole saved sound doesn't convert it again; a shorter part does.
        await fixture.Sender.Send(new UpdateSoundCommand(Guild, added.Id, "Horn", 1, 100, true, Cut: new SoundCut(0, added.DurationMs)));
        Assert.Equal(new SoundCut(3000, 8000), fixture.Codec.LastCut);
        await fixture.Sender.Send(new UpdateSoundCommand(Guild, added.Id, "Horn", 1, 100, true, Cut: new SoundCut(200, 1000)));
        Assert.Equal(new SoundCut(200, 1000), fixture.Codec.LastCut);
    }

    private sealed class Fixture : IDisposable
    {
        public SqliteTestDatabase Database { get; private set; } = null!;
        private ServiceProvider application = null!;
        public MutableClock Clock { get; } = new();
        public FakeVoice Voice { get; } = new();
        public FakeCodec Codec { get; } = new();
        public ISender Sender => application.GetRequiredService<ISender>();
        public ISoundpadStore Store => Database.Services.GetRequiredService<ISoundpadStore>();
        public ICoinStore Coins => Database.Services.GetRequiredService<ICoinStore>();

        public static async Task<Fixture> CreateAsync(SoundpadSettings settings)
        {
            var fixture = new Fixture { Database = await SqliteTestDatabase.CreateAsync() };
            await fixture.Store.SaveSettingsAsync(settings);
            await fixture.Coins.SaveSettingsAsync(new CoinSettings(Guild, true));
            fixture.application = new ServiceCollection().AddLogging()
                .AddSingleton(fixture.Store)
                .AddSingleton(fixture.Coins)
                .AddSingleton(fixture.Database.Services.GetRequiredService<HappyMix.Application.Abstractions.Polls.IPollStore>())
                .AddSingleton(fixture.Database.Services.GetRequiredService<HappyMix.Application.Abstractions.Guilds.IAccountLinkStore>())
                .AddSingleton<IClock>(fixture.Clock)
                .AddSingleton<ISoundpadVoice>(fixture.Voice)
                .AddSingleton<ISoundCodec>(fixture.Codec)
                .AddApplication().BuildServiceProvider();
            return fixture;
        }

        public async Task<Sound> AddSoundAsync(string name, int price)
        {
            var sound = new Sound(Guid.NewGuid(), Guild, name, price, 100, true, 1000, Admin, Clock.UtcNow, 0);
            await Store.AddSoundAsync(sound, [1, 2]);
            return sound;
        }

        public Task<long?> GiveAsync(ulong user, long amount) => Coins.AddAsync(Guild, user, amount, "adjust", null, null, Clock.UtcNow, false);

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

    internal sealed class FakeVoice : ISoundpadVoice
    {
        public ulong? BotIn { get; set; }
        public bool JoinFails { get; set; }
        public Dictionary<ulong, ulong> In { get; } = [];
        public Dictionary<ulong, int> People { get; } = [];
        public List<QueuedSound> Queue { get; } = [];

        public SoundpadVoiceState State(ulong guildId) => new(BotIn, BotIn?.ToString(System.Globalization.CultureInfo.InvariantCulture), null, Queue.Count, null, 0);
        public ulong? MemberChannel(ulong guildId, ulong userId) => In.TryGetValue(userId, out var channel) ? channel : null;
        public int PeopleIn(ulong guildId, ulong channelId) => People.GetValueOrDefault(channelId);

        public Task<string?> JoinAsync(ulong guildId, ulong channelId, CancellationToken cancellationToken = default)
        {
            if (JoinFails)
                return Task.FromResult<string?>("no permission");
            BotIn = channelId;
            return Task.FromResult<string?>(null);
        }

        public Task LeaveAsync(ulong guildId, CancellationToken cancellationToken = default)
        {
            BotIn = null;
            return Task.CompletedTask;
        }

        public bool Enqueue(ulong guildId, QueuedSound sound, int queueSize)
        {
            if (BotIn is null || Queue.Count >= queueSize)
                return false;
            Queue.Add(sound);
            return true;
        }

        public Task<IReadOnlyList<VoiceCheck>> TestAsync(ulong guildId, ulong channelId, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<VoiceCheck>>([]);
    }

    internal sealed class FakeCodec : ISoundCodec
    {
        public int LastMaxSeconds { get; private set; }

        public Task<bool> AvailableAsync(CancellationToken cancellationToken = default) => Task.FromResult(true);

        /// <summary>A file starting with 0 isn't audio; anything else becomes 9 followed by its bytes, as long as the cut or 1.5 seconds.</summary>
        public SoundCut? LastCut { get; private set; }

        public Task<ConvertedSound?> ConvertAsync(byte[] file, int maxSeconds, SoundCut? cut = null, CancellationToken cancellationToken = default)
        {
            LastMaxSeconds = maxSeconds;
            LastCut = cut;
            return Task.FromResult(file[0] == 0 ? null : new ConvertedSound([9, .. file], cut is { EndMs: > 0 } ? cut.EndMs - cut.StartMs : 1500));
        }

        public Task<byte[]> DecodeAsync(byte[] audio, CancellationToken cancellationToken = default) => Task.FromResult(audio);
    }
}
