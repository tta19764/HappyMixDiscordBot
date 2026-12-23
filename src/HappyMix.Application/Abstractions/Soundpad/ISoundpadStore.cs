namespace HappyMix.Application.Abstractions.Soundpad;

/// <summary>Who may call the bot into a voice channel.</summary>
public static class SoundpadCallers
{
    public const string Everyone = "everyone", Admins = "admins";
    public static string Normalize(string? value) => value == Admins ? Admins : Everyone;
}

/// <summary>
/// A server's soundpad choices. <see cref="StayInChannel"/> keeps the bot in its channel until someone sends it away
/// (it comes back after a restart); otherwise it leaves after <see cref="IdleMinutes"/> without a sound. With
/// <see cref="LeaveWhenAlone"/> it also leaves when nobody else is left in the channel.
/// </summary>
public sealed record SoundpadSettings(
    ulong GuildId,
    bool Enabled = false,
    string WhoCanCall = SoundpadCallers.Everyone,
    int CallPrice = 0,
    bool StayInChannel = false,
    int IdleMinutes = 10,
    bool LeaveWhenAlone = true,
    int CooldownSeconds = 10,
    int MaxPerMinute = 6,
    int MaxSeconds = 10,
    int QueueSize = 3,
    bool MustBeInChannel = true,
    bool AdminsPlayFree = false,
    bool MoveBusyBot = false,
    int Volume = 100,
    ulong LastChannelId = 0);

/// <summary>
/// A sound of the server's soundpad. <see cref="Volume"/> is a percent of the clip's own loudness. <see cref="Emoji"/> is
/// shown on its Discord button (a Unicode emoji or a server emoji like &lt;:name:id&gt;); the picture shows on the dashboard.
/// </summary>
public sealed record Sound(Guid Id, ulong GuildId, string Name, int Price, int Volume, bool Enabled, int DurationMs, ulong CreatedBy,
    DateTimeOffset CreatedAt, int Plays, string? Emoji = null, bool HasPicture = false);

/// <summary>A sound's picture.</summary>
public sealed record SoundPicture(byte[] Data, string ContentType);

/// <summary>A member who may not use the soundpad.</summary>
public sealed record SoundpadBan(ulong UserId, ulong By, DateTimeOffset At, string? Reason);

/// <summary>A sound someone played (or the bot being called, with a null sound), for limits and the admin log.</summary>
public sealed record SoundPlay(ulong UserId, Guid? SoundId, string Name, int Price, DateTimeOffset At, bool Played);

public interface ISoundpadStore
{
    Task<SoundpadSettings> GetSettingsAsync(ulong guildId, CancellationToken cancellationToken = default);
    Task SaveSettingsAsync(SoundpadSettings settings, CancellationToken cancellationToken = default);
    /// <summary>Servers whose bot should be back in a channel after a restart.</summary>
    Task<IReadOnlyList<SoundpadSettings>> ListStayingAsync(CancellationToken cancellationToken = default);
    Task SetLastChannelAsync(ulong guildId, ulong channelId, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<Sound>> SoundsAsync(ulong guildId, CancellationToken cancellationToken = default);
    Task<Sound?> SoundAsync(ulong guildId, Guid soundId, CancellationToken cancellationToken = default);
    /// <summary>The sound's audio (Ogg Opus), or null.</summary>
    Task<byte[]?> AudioAsync(ulong guildId, Guid soundId, CancellationToken cancellationToken = default);
    Task AddSoundAsync(Sound sound, byte[] audio, CancellationToken cancellationToken = default);
    Task UpdateSoundAsync(Sound sound, CancellationToken cancellationToken = default);
    /// <summary>Replaces a sound's audio after it was cut again.</summary>
    Task ReplaceAudioAsync(ulong guildId, Guid soundId, byte[] audio, int durationMs, CancellationToken cancellationToken = default);
    Task<SoundPicture?> PictureAsync(ulong guildId, Guid soundId, CancellationToken cancellationToken = default);
    /// <summary>Sets or (with null) removes a sound's picture.</summary>
    Task SetPictureAsync(ulong guildId, Guid soundId, SoundPicture? picture, CancellationToken cancellationToken = default);
    Task DeleteSoundAsync(ulong guildId, Guid soundId, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<SoundpadBan>> BansAsync(ulong guildId, CancellationToken cancellationToken = default);
    Task BanAsync(ulong guildId, SoundpadBan ban, CancellationToken cancellationToken = default);
    Task UnbanAsync(ulong guildId, ulong userId, CancellationToken cancellationToken = default);

    Task<long> AddPlayAsync(ulong guildId, SoundPlay play, CancellationToken cancellationToken = default);
    /// <summary>Marks a play as not played (the coins were given back).</summary>
    Task MarkNotPlayedAsync(long playId, CancellationToken cancellationToken = default);
    /// <summary>Newest first; one member's with <paramref name="userId"/>.</summary>
    Task<IReadOnlyList<SoundPlay>> PlaysAsync(ulong guildId, ulong? userId, DateTimeOffset since, int limit, CancellationToken cancellationToken = default);
}

/// <summary>Turns an uploaded file into the soundpad's format and back into sound for Discord.</summary>
public interface ISoundCodec
{
    /// <summary>Whether the converter (ffmpeg) can be used here.</summary>
    Task<bool> AvailableAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Converts any audio or video file to Ogg Opus, cut to <paramref name="maxSeconds"/> and evened out in loudness.
    /// Null when the file isn't audio the converter understands.
    /// </summary>
    Task<ConvertedSound?> ConvertAsync(byte[] file, int maxSeconds, SoundCut? cut = null, CancellationToken cancellationToken = default);

    /// <summary>48 kHz 16-bit stereo PCM of a converted sound.</summary>
    Task<byte[]> DecodeAsync(byte[] audio, CancellationToken cancellationToken = default);
}

public sealed record ConvertedSound(byte[] Audio, int DurationMs);

/// <summary>The part of a file to keep: from <paramref name="StartMs"/> to <paramref name="EndMs"/> (0 = to the end).</summary>
public sealed record SoundCut(int StartMs, int EndMs)
{
    /// <summary>A cut from form values, or null when it keeps the whole file.</summary>
    public static SoundCut? From(int startMs, int endMs)
    {
        startMs = Math.Max(0, startMs);
        endMs = Math.Max(0, endMs);
        if (endMs != 0 && endMs <= startMs)
            endMs = 0;
        return startMs == 0 && endMs == 0 ? null : new SoundCut(startMs, endMs);
    }
}

/// <summary>What the bot is doing in voice on one server.</summary>
/// <param name="Waiting">The sounds that play next, the first one first.</param>
public sealed record SoundpadVoiceState(ulong? ChannelId, string? ChannelName, QueuedSound? Playing, IReadOnlyList<QueuedSound> Waiting, DateTimeOffset? Since, int Listeners);

/// <summary>A sound waiting to be played.</summary>
public sealed record QueuedSound(Guid SoundId, string Name, int Volume, ulong UserId, long PlayId, int Price);

/// <summary>One check of the voice test.</summary>
public sealed record VoiceCheck(string Name, bool Ok, string? Detail);

/// <summary>The bot's voice connection: joining, leaving and playing, kept by the Discord side.</summary>
public interface ISoundpadVoice
{
    SoundpadVoiceState State(ulong guildId);
    /// <summary>The voice channel the member is in now, or null.</summary>
    ulong? MemberChannel(ulong guildId, ulong userId);
    /// <summary>People other than the bot in a voice channel.</summary>
    int PeopleIn(ulong guildId, ulong channelId);
    /// <summary>Joins (or moves to) a channel; null when it worked, otherwise why not.</summary>
    Task<string?> JoinAsync(ulong guildId, ulong channelId, CancellationToken cancellationToken = default);
    Task LeaveAsync(ulong guildId, CancellationToken cancellationToken = default);
    /// <summary>Adds a sound to the queue; false when the bot isn't in a channel or the queue is full.</summary>
    bool Enqueue(ulong guildId, QueuedSound sound, int queueSize);
    /// <summary>Checks the audio libraries, joins the channel and plays a short beep.</summary>
    Task<IReadOnlyList<VoiceCheck>> TestAsync(ulong guildId, ulong channelId, CancellationToken cancellationToken = default);
}
