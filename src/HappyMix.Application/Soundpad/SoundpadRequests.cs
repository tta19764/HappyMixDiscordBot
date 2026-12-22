using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Soundpad;

public static class SoundpadRules
{
    public const string CoinKind = "sound";
    public const string CallNote = "call";
    public const int MaxPrice = 100_000, MaxSounds = 60, MaxNameLength = 40, MaxFileBytes = 8 * 1024 * 1024;
    public const int MaxClipSeconds = 30, MaxIdleMinutes = 240, MaxCooldownSeconds = 3600, MaxPerMinuteLimit = 60, MaxQueue = 20;
    public const int MinVolume = 10, MaxVolume = 200, MaxPictureBytes = 1024 * 1024, MaxEmojiLength = 64;

    /// <summary>The picture's type from its first bytes (PNG, JPEG, GIF or WebP), or null for anything else.</summary>
    public static string? PictureType(byte[] data) => data switch
    {
        [0x89, 0x50, 0x4E, 0x47, ..] => "image/png",
        [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
        [0x47, 0x49, 0x46, 0x38, ..] => "image/gif",
        [0x52, 0x49, 0x46, 0x46, _, _, _, _, 0x57, 0x45, 0x42, 0x50, ..] => "image/webp",
        _ => null
    };

    /// <summary>A trimmed emoji text, or null when empty.</summary>
    public static string? CleanEmoji(string? emoji) =>
        string.IsNullOrWhiteSpace(emoji) ? null : emoji.Trim() is { Length: <= MaxEmojiLength } text ? text : null;

    /// <summary>Keeps every choice in its allowed range.</summary>
    public static SoundpadSettings Clamp(SoundpadSettings settings) => settings with
    {
        WhoCanCall = SoundpadCallers.Normalize(settings.WhoCanCall),
        CallPrice = Math.Clamp(settings.CallPrice, 0, MaxPrice),
        IdleMinutes = Math.Clamp(settings.IdleMinutes, 1, MaxIdleMinutes),
        CooldownSeconds = Math.Clamp(settings.CooldownSeconds, 0, MaxCooldownSeconds),
        MaxPerMinute = Math.Clamp(settings.MaxPerMinute, 0, MaxPerMinuteLimit),
        MaxSeconds = Math.Clamp(settings.MaxSeconds, 1, MaxClipSeconds),
        QueueSize = Math.Clamp(settings.QueueSize, 1, MaxQueue),
        Volume = Math.Clamp(settings.Volume, MinVolume, MaxVolume)
    };

    /// <summary>The price a member pays: free for administrators when the server says so.</summary>
    public static int PriceFor(int price, bool isAdmin, SoundpadSettings settings) => isAdmin && settings.AdminsPlayFree ? 0 : price;

    /// <summary>Seconds left before the member may play again (0 when they may).</summary>
    public static int CooldownLeft(SoundpadSettings settings, IEnumerable<SoundPlay> own, DateTimeOffset now)
    {
        if (settings.CooldownSeconds <= 0)
            return 0;
        var last = own.Where(play => play.Played && play.SoundId is not null).Select(play => (DateTimeOffset?)play.At).Max();
        return last is null ? 0 : Math.Max(0, (int)Math.Ceiling((last.Value.AddSeconds(settings.CooldownSeconds) - now).TotalSeconds));
    }
}

/// <summary>The member's Soundpad page.</summary>
public sealed record SoundpadOverview(SoundpadSettings Settings, IReadOnlyList<Sound> Sounds, bool CoinsOn, long Balance, SoundpadBan? Ban,
    SoundpadVoiceState Voice, ulong? MemberChannel, int CooldownLeft, IReadOnlyList<SoundPlay> Recent);

/// <summary>The administrators' Soundpad settings page.</summary>
public sealed record SoundpadAdmin(SoundpadSettings Settings, IReadOnlyList<Sound> Sounds, IReadOnlyList<SoundpadBan> Bans,
    IReadOnlyList<SoundPlay> Plays, SoundpadVoiceState Voice, bool CoinsOn, bool CodecAvailable);

public sealed record GetSoundpadQuery(ulong GuildId, ulong UserId) : IQuery<SoundpadOverview>;

public sealed record GetSoundpadAdminQuery(ulong GuildId) : IQuery<SoundpadAdmin>;

public sealed record SaveSoundpadSettingsCommand(SoundpadSettings Settings) : ICommand<SoundpadSettings>;

/// <summary>Converts an uploaded file and adds it as a sound.</summary>
/// <summary>Adds a sound from a file, keeping <paramref name="Cut"/> of it when given.</summary>
public sealed record AddSoundCommand(ulong GuildId, string Name, int Price, int Volume, byte[] File, ulong By, string? Emoji = null, byte[]? Picture = null,
    SoundCut? Cut = null) : ICommand<Sound>;

/// <summary>Changes a sound; a new <paramref name="Picture"/> replaces the old one, <paramref name="RemovePicture"/> drops it.</summary>
/// <remarks><paramref name="Cut"/> trims the saved sound further; it can only make it shorter.</remarks>
public sealed record UpdateSoundCommand(ulong GuildId, Guid SoundId, string Name, int Price, int Volume, bool Enabled, string? Emoji = null,
    byte[]? Picture = null, bool RemovePicture = false, SoundCut? Cut = null) : ICommand<Sound>;

public sealed record DeleteSoundCommand(ulong GuildId, Guid SoundId) : ICommand;

public sealed record GetSoundpadBansQuery(ulong GuildId) : IQuery<IReadOnlyList<SoundpadBan>>;

public sealed record BanFromSoundpadCommand(ulong GuildId, ulong UserId, ulong By, string? Reason) : ICommand;

public sealed record UnbanFromSoundpadCommand(ulong GuildId, ulong UserId) : ICommand;

/// <summary>Brings the bot to the voice channel the member is in. Returns the channel's name.</summary>
public sealed record CallSoundpadBotCommand(ulong GuildId, ulong UserId, bool IsAdmin) : ICommand<string>;

/// <summary>Sends the bot out of voice: someone in its channel, or an administrator.</summary>
public sealed record SendSoundpadBotAwayCommand(ulong GuildId, ulong UserId, bool IsAdmin) : ICommand;

/// <summary>Pays for a sound and puts it in the bot's queue. Returns the new balance.</summary>
public sealed record PlaySoundCommand(ulong GuildId, ulong UserId, Guid SoundId, bool IsAdmin) : ICommand<long>;

/// <summary>Gives the coins of a queued sound back when it couldn't be played.</summary>
public sealed record RefundSoundCommand(ulong GuildId, QueuedSound Sound) : ICommand;

internal sealed class SoundpadHandlers(ISoundpadStore store, ICoinStore coins, ISoundpadVoice voice, ISoundCodec codec, IClock clock) :
    IQueryHandler<GetSoundpadQuery, SoundpadOverview>, IQueryHandler<GetSoundpadAdminQuery, SoundpadAdmin>,
    ICommandHandler<SaveSoundpadSettingsCommand, SoundpadSettings>, ICommandHandler<AddSoundCommand, Sound>,
    ICommandHandler<UpdateSoundCommand, Sound>, ICommandHandler<DeleteSoundCommand>, ICommandHandler<BanFromSoundpadCommand>,
    ICommandHandler<UnbanFromSoundpadCommand>, IQueryHandler<GetSoundpadBansQuery, IReadOnlyList<SoundpadBan>>, ICommandHandler<CallSoundpadBotCommand, string>, ICommandHandler<SendSoundpadBotAwayCommand>,
    ICommandHandler<PlaySoundCommand, long>, ICommandHandler<RefundSoundCommand>
{
    internal static readonly ErrorDescriptor Off = new("Soundpad.Off", "The soundpad is off on this server.");
    internal static readonly ErrorDescriptor Banned = new("Soundpad.Banned", "The administrators turned the soundpad off for you.");
    internal static readonly ErrorDescriptor NotInVoice = new("Soundpad.NotInVoice", "Join a voice channel first.");
    internal static readonly ErrorDescriptor AdminsOnly = new("Soundpad.AdminsOnly", "Only administrators can call the bot on this server.");
    internal static readonly ErrorDescriptor AlreadyHere = new("Soundpad.AlreadyHere", "The bot is already in your channel.");
    internal static readonly ErrorDescriptor Busy = new("Soundpad.Busy", "The bot is busy in another channel with people in it.");
    internal static readonly ErrorDescriptor NotConnected = new("Soundpad.NotConnected", "The bot isn't in a voice channel. Call it first.");
    internal static readonly ErrorDescriptor NotWithBot = new("Soundpad.NotWithBot", "Join the bot's voice channel to play sounds.");
    internal static readonly ErrorDescriptor Cooldown = new("Soundpad.Cooldown", "Wait a little before your next sound.");
    internal static readonly ErrorDescriptor TooMany = new("Soundpad.TooMany", "Too many sounds this minute. Try again shortly.");
    internal static readonly ErrorDescriptor QueueFull = new("Soundpad.QueueFull", "The queue is full. Try again when a sound ends.");
    internal static readonly ErrorDescriptor NoSound = new("Soundpad.NoSound", "That sound isn't available.");
    internal static readonly ErrorDescriptor TooPoor = new("Soundpad.TooPoor", "You don't have enough coins for that.");
    internal static readonly ErrorDescriptor CoinsOff = new("Soundpad.CoinsOff", "Coins are off, so paid sounds can't be played.");
    internal static readonly ErrorDescriptor CantJoin = new("Soundpad.CantJoin", "The bot couldn't join that channel. Check it may connect and speak there.");
    internal static readonly ErrorDescriptor NoName = new("Soundpad.NoName", "Give the sound a name.");
    internal static readonly ErrorDescriptor TooBig = new("Soundpad.TooBig", "The file is too big (8 MB at most).");
    internal static readonly ErrorDescriptor NotAudio = new("Soundpad.NotAudio", "That file isn't audio the bot can read.");
    internal static readonly ErrorDescriptor NoConverter = new("Soundpad.NoConverter", "The bot can't convert sounds here (ffmpeg is missing).");
    internal static readonly ErrorDescriptor TooManySounds = new("Soundpad.TooManySounds", "The soundpad is full (60 sounds at most).");
    internal static readonly ErrorDescriptor BadPicture = new("Soundpad.BadPicture", "The picture must be a PNG, JPEG, GIF or WebP of 1 MB at most.");
    internal static readonly ErrorDescriptor NotYou = new("Soundpad.NotYou", "Only people in the bot's channel or administrators can send it away.");

    public async Task<Result<SoundpadOverview>> Handle(GetSoundpadQuery query, CancellationToken cancellationToken)
    {
        var settings = await store.GetSettingsAsync(query.GuildId, cancellationToken);
        var now = clock.UtcNow;
        var own = await store.PlaysAsync(query.GuildId, query.UserId, now.AddHours(-1), 20, cancellationToken);
        var ban = (await store.BansAsync(query.GuildId, cancellationToken)).FirstOrDefault(item => item.UserId == query.UserId);
        return Result.Success(new SoundpadOverview(settings,
            (await store.SoundsAsync(query.GuildId, cancellationToken)).Where(sound => sound.Enabled).ToArray(),
            (await coins.GetSettingsAsync(query.GuildId, cancellationToken)).Enabled,
            await coins.BalanceAsync(query.GuildId, query.UserId, cancellationToken), ban, voice.State(query.GuildId),
            voice.MemberChannel(query.GuildId, query.UserId), SoundpadRules.CooldownLeft(settings, own, now),
            await store.PlaysAsync(query.GuildId, null, now.AddDays(-1), 10, cancellationToken)));
    }

    public async Task<Result<SoundpadAdmin>> Handle(GetSoundpadAdminQuery query, CancellationToken cancellationToken) =>
        Result.Success(new SoundpadAdmin(await store.GetSettingsAsync(query.GuildId, cancellationToken),
            await store.SoundsAsync(query.GuildId, cancellationToken), await store.BansAsync(query.GuildId, cancellationToken),
            await store.PlaysAsync(query.GuildId, null, clock.UtcNow.AddDays(-30), 50, cancellationToken), voice.State(query.GuildId),
            (await coins.GetSettingsAsync(query.GuildId, cancellationToken)).Enabled, await codec.AvailableAsync(cancellationToken)));

    public async Task<Result<SoundpadSettings>> Handle(SaveSoundpadSettingsCommand command, CancellationToken cancellationToken)
    {
        var old = await store.GetSettingsAsync(command.Settings.GuildId, cancellationToken);
        var settings = SoundpadRules.Clamp(command.Settings) with { LastChannelId = old.LastChannelId };
        await store.SaveSettingsAsync(settings, cancellationToken);
        if (!settings.Enabled && voice.State(settings.GuildId).ChannelId is not null)
            await voice.LeaveAsync(settings.GuildId, cancellationToken);
        return Result.Success(settings);
    }

    public async Task<Result<Sound>> Handle(AddSoundCommand command, CancellationToken cancellationToken)
    {
        string name = CleanName(command.Name);
        if (name.Length == 0)
            return Result.Failure<Sound>(NoName);
        if (command.File.Length == 0 || command.File.Length > SoundpadRules.MaxFileBytes)
            return Result.Failure<Sound>(command.File.Length == 0 ? NotAudio : TooBig);
        if (Picture(command.Picture) is { IsFailure: true } badPicture)
            return Result.Failure<Sound>(badPicture.Error);
        if ((await store.SoundsAsync(command.GuildId, cancellationToken)).Count >= SoundpadRules.MaxSounds)
            return Result.Failure<Sound>(TooManySounds);
        if (!await codec.AvailableAsync(cancellationToken))
            return Result.Failure<Sound>(NoConverter);
        var settings = await store.GetSettingsAsync(command.GuildId, cancellationToken);
        if (await codec.ConvertAsync(command.File, settings.MaxSeconds, command.Cut, cancellationToken) is not { } converted)
            return Result.Failure<Sound>(NotAudio);
        var sound = new Sound(Guid.NewGuid(), command.GuildId, name, Math.Clamp(command.Price, 0, SoundpadRules.MaxPrice),
            Math.Clamp(command.Volume, SoundpadRules.MinVolume, SoundpadRules.MaxVolume), true, converted.DurationMs, command.By, clock.UtcNow, 0,
            SoundpadRules.CleanEmoji(command.Emoji));
        await store.AddSoundAsync(sound, converted.Audio, cancellationToken);
        if (Picture(command.Picture).Value is { } picture)
        {
            await store.SetPictureAsync(sound.GuildId, sound.Id, picture, cancellationToken);
            sound = sound with { HasPicture = true };
        }
        return Result.Success(sound);
    }

    public async Task<Result<Sound>> Handle(UpdateSoundCommand command, CancellationToken cancellationToken)
    {
        if (await store.SoundAsync(command.GuildId, command.SoundId, cancellationToken) is not { } sound)
            return Result.Failure<Sound>(NoSound);
        string name = CleanName(command.Name);
        if (name.Length == 0)
            return Result.Failure<Sound>(NoName);
        var picture = Picture(command.Picture);
        if (picture.IsFailure)
            return Result.Failure<Sound>(picture.Error);
        var changed = sound with
        {
            Name = name, Price = Math.Clamp(command.Price, 0, SoundpadRules.MaxPrice), Enabled = command.Enabled,
            Volume = Math.Clamp(command.Volume, SoundpadRules.MinVolume, SoundpadRules.MaxVolume), Emoji = SoundpadRules.CleanEmoji(command.Emoji)
        };
        if (command.Cut is { } cut && (cut.StartMs > 0 || (cut.EndMs > 0 && cut.EndMs < sound.DurationMs)))
        {
            var settings = await store.GetSettingsAsync(command.GuildId, cancellationToken);
            if (await store.AudioAsync(command.GuildId, sound.Id, cancellationToken) is not { } audio
                || await codec.ConvertAsync(audio, settings.MaxSeconds, cut, cancellationToken) is not { } converted)
                return Result.Failure<Sound>(NotAudio);
            await store.ReplaceAudioAsync(sound.GuildId, sound.Id, converted.Audio, converted.DurationMs, cancellationToken);
            changed = changed with { DurationMs = converted.DurationMs };
        }
        await store.UpdateSoundAsync(changed, cancellationToken);
        if (picture.Value is not null || command.RemovePicture)
        {
            await store.SetPictureAsync(sound.GuildId, sound.Id, picture.Value, cancellationToken);
            changed = changed with { HasPicture = picture.Value is not null };
        }
        return Result.Success(changed);
    }

    public async Task<Result> Handle(DeleteSoundCommand command, CancellationToken cancellationToken)
    {
        await store.DeleteSoundAsync(command.GuildId, command.SoundId, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<IReadOnlyList<SoundpadBan>>> Handle(GetSoundpadBansQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.BansAsync(query.GuildId, cancellationToken));

    public async Task<Result> Handle(BanFromSoundpadCommand command, CancellationToken cancellationToken)
    {
        string? reason = string.IsNullOrWhiteSpace(command.Reason) ? null : command.Reason.Trim()[..Math.Min(command.Reason.Trim().Length, 200)];
        await store.BanAsync(command.GuildId, new SoundpadBan(command.UserId, command.By, clock.UtcNow, reason), cancellationToken);
        return Result.Success();
    }

    public async Task<Result> Handle(UnbanFromSoundpadCommand command, CancellationToken cancellationToken)
    {
        await store.UnbanAsync(command.GuildId, command.UserId, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<string>> Handle(CallSoundpadBotCommand command, CancellationToken cancellationToken)
    {
        var settings = await store.GetSettingsAsync(command.GuildId, cancellationToken);
        if (await RefuseAsync(settings, command.UserId, cancellationToken) is { } refused)
            return Result.Failure<string>(refused);
        if (settings.WhoCanCall == SoundpadCallers.Admins && !command.IsAdmin)
            return Result.Failure<string>(AdminsOnly);
        if (voice.MemberChannel(command.GuildId, command.UserId) is not { } channel)
            return Result.Failure<string>(NotInVoice);
        var state = voice.State(command.GuildId);
        if (state.ChannelId == channel)
            return Result.Failure<string>(AlreadyHere);
        if (state.ChannelId is { } current && !command.IsAdmin && !settings.MoveBusyBot && voice.PeopleIn(command.GuildId, current) > 0)
            return Result.Failure<string>(Busy);

        var now = clock.UtcNow;
        int price = SoundpadRules.PriceFor(settings.CallPrice, command.IsAdmin, settings);
        if (price > 0)
        {
            if (!(await coins.GetSettingsAsync(command.GuildId, cancellationToken)).Enabled)
                return Result.Failure<string>(CoinsOff);
            if (await coins.AddAsync(command.GuildId, command.UserId, -price, SoundpadRules.CoinKind, SoundpadRules.CallNote, null, now, false, cancellationToken) is null)
                return Result.Failure<string>(TooPoor);
        }
        if (await voice.JoinAsync(command.GuildId, channel, cancellationToken) is not null)
        {
            if (price > 0)
                await coins.AddAsync(command.GuildId, command.UserId, price, SoundpadRules.CoinKind, SoundpadRules.CallNote, null, clock.UtcNow, true, cancellationToken);
            return Result.Failure<string>(CantJoin);
        }
        await store.AddPlayAsync(command.GuildId, new SoundPlay(command.UserId, null, SoundpadRules.CallNote, price, now, true), cancellationToken);
        await store.SetLastChannelAsync(command.GuildId, channel, cancellationToken);
        return Result.Success(voice.State(command.GuildId).ChannelName ?? "");
    }

    public async Task<Result> Handle(SendSoundpadBotAwayCommand command, CancellationToken cancellationToken)
    {
        var state = voice.State(command.GuildId);
        if (state.ChannelId is not { } channel)
            return Result.Success();
        if (!command.IsAdmin && voice.MemberChannel(command.GuildId, command.UserId) != channel)
            return Result.Failure(NotYou);
        if (!command.IsAdmin && await RefuseAsync(await store.GetSettingsAsync(command.GuildId, cancellationToken), command.UserId, cancellationToken) == Banned)
            return Result.Failure(Banned);
        await voice.LeaveAsync(command.GuildId, cancellationToken);
        await store.SetLastChannelAsync(command.GuildId, 0, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<long>> Handle(PlaySoundCommand command, CancellationToken cancellationToken)
    {
        var settings = await store.GetSettingsAsync(command.GuildId, cancellationToken);
        if (await RefuseAsync(settings, command.UserId, cancellationToken) is { } refused)
            return Result.Failure<long>(refused);
        if (await store.SoundAsync(command.GuildId, command.SoundId, cancellationToken) is not { Enabled: true } sound)
            return Result.Failure<long>(NoSound);
        if (voice.State(command.GuildId).ChannelId is not { } channel)
            return Result.Failure<long>(NotConnected);
        if (settings.MustBeInChannel && voice.MemberChannel(command.GuildId, command.UserId) != channel)
            return Result.Failure<long>(NotWithBot);

        var now = clock.UtcNow;
        var recent = await store.PlaysAsync(command.GuildId, null, now.AddMinutes(-1), 200, cancellationToken);
        var own = await store.PlaysAsync(command.GuildId, command.UserId, now.AddSeconds(-Math.Max(1, settings.CooldownSeconds)), 20, cancellationToken);
        if (SoundpadRules.CooldownLeft(settings, own, now) > 0)
            return Result.Failure<long>(Cooldown);
        if (settings.MaxPerMinute > 0 && recent.Count(play => play.Played && play.SoundId is not null) >= settings.MaxPerMinute)
            return Result.Failure<long>(TooMany);

        int price = SoundpadRules.PriceFor(sound.Price, command.IsAdmin, settings);
        long balance = await coins.BalanceAsync(command.GuildId, command.UserId, cancellationToken);
        if (price > 0)
        {
            if (!(await coins.GetSettingsAsync(command.GuildId, cancellationToken)).Enabled)
                return Result.Failure<long>(CoinsOff);
            if (await coins.AddAsync(command.GuildId, command.UserId, -price, SoundpadRules.CoinKind, sound.Name, null, now, false, cancellationToken) is not { } left)
                return Result.Failure<long>(TooPoor);
            balance = left;
        }
        long playId = await store.AddPlayAsync(command.GuildId, new SoundPlay(command.UserId, sound.Id, sound.Name, price, now, true), cancellationToken);
        int volume = (int)Math.Round(sound.Volume * settings.Volume / 100.0);
        if (!voice.Enqueue(command.GuildId, new QueuedSound(sound.Id, sound.Name, volume, command.UserId, playId, price), settings.QueueSize))
        {
            await RefundAsync(command.GuildId, command.UserId, playId, price, sound.Name, cancellationToken);
            return Result.Failure<long>(QueueFull);
        }
        await store.UpdateSoundAsync(sound with { Plays = sound.Plays + 1 }, cancellationToken);
        return Result.Success(balance);
    }

    public async Task<Result> Handle(RefundSoundCommand command, CancellationToken cancellationToken)
    {
        await RefundAsync(command.GuildId, command.Sound.UserId, command.Sound.PlayId, command.Sound.Price, command.Sound.Name, cancellationToken);
        return Result.Success();
    }

    private async Task RefundAsync(ulong guildId, ulong userId, long playId, int price, string name, CancellationToken cancellationToken)
    {
        await store.MarkNotPlayedAsync(playId, cancellationToken);
        if (price > 0)
            await coins.AddAsync(guildId, userId, price, SoundpadRules.CoinKind, name, null, clock.UtcNow, true, cancellationToken);
    }

    private async Task<ErrorDescriptor?> RefuseAsync(SoundpadSettings settings, ulong userId, CancellationToken cancellationToken)
    {
        if (!settings.Enabled)
            return Off;
        return (await store.BansAsync(settings.GuildId, cancellationToken)).Any(ban => ban.UserId == userId) ? Banned : null;
    }

    /// <summary>No picture (success with null), a checked picture, or why it can't be used.</summary>
    private static Result<SoundPicture?> Picture(byte[]? data)
    {
        if (data is null || data.Length == 0)
            return Result.Success<SoundPicture?>(null);
        return data.Length <= SoundpadRules.MaxPictureBytes && SoundpadRules.PictureType(data) is { } type
            ? Result.Success<SoundPicture?>(new SoundPicture(data, type))
            : Result.Failure<SoundPicture?>(BadPicture);
    }

    private static string CleanName(string? name)
    {
        string clean = string.Join(' ', (name ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return clean.Length > SoundpadRules.MaxNameLength ? clean[..SoundpadRules.MaxNameLength] : clean;
    }
}
