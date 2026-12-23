using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using Discord;
using Discord.Audio;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Application.Soundpad;
using MediatR;

namespace HappyMix.Bot.Services;

/// <summary>A voice connection the soundpad plays into.</summary>
public interface IVoiceSession : IAsyncDisposable
{
    bool Connected { get; }
    /// <summary>Plays 48 kHz 16-bit stereo PCM to the end.</summary>
    Task PlayAsync(byte[] pcm, CancellationToken cancellationToken);
}

/// <summary>Opens voice connections; the preview has a pretend one.</summary>
public interface IVoiceLink
{
    Task<IVoiceSession> ConnectAsync(SocketVoiceChannel channel, CancellationToken cancellationToken);
}

/// <summary>Discord voice through Discord.Net (opus, libsodium and libdave must sit next to the app).</summary>
public sealed class DiscordVoiceLink : IVoiceLink
{
    public async Task<IVoiceSession> ConnectAsync(SocketVoiceChannel channel, CancellationToken cancellationToken)
    {
        var client = await channel.ConnectAsync(selfDeaf: true).WaitAsync(TimeSpan.FromSeconds(20), cancellationToken);
        return new Session(channel, client);
    }

    private sealed class Session(SocketVoiceChannel channel, IAudioClient client) : IVoiceSession
    {
        private AudioOutStream? stream;

        public bool Connected => client.ConnectionState == ConnectionState.Connected;

        public async Task PlayAsync(byte[] pcm, CancellationToken cancellationToken)
        {
            stream ??= client.CreatePCMStream(AudioApplication.Mixed, bufferMillis: 200);
            await stream.WriteAsync(pcm, cancellationToken);
            await stream.FlushAsync(cancellationToken);
        }

        public async ValueTask DisposeAsync()
        {
            if (stream is not null)
                await stream.DisposeAsync();
            try { await channel.DisconnectAsync(); }
            catch (Exception) { /* already gone */ }
            client.Dispose();
        }
    }
}

/// <summary>
/// The soundpad in voice: one connection per server, a queue of paid sounds played one after another, and leaving when
/// idle or alone (unless the server keeps the bot in its channel, in which case it also comes back after a restart).
/// </summary>
public sealed partial class SoundpadPlayer(DiscordSocketClient discord, IVoiceLink link, ISoundpadStore store, ISoundCodec codec,
    IServiceScopeFactory scopes, DiscordSocketConfig socketConfig, TimeProvider clock, LiveHub hub, ILogger<SoundpadPlayer> logger) : ISoundpadVoice, IHostedService, IDisposable
{
    private static readonly TimeSpan CheckEvery = TimeSpan.FromSeconds(30);
    private readonly ConcurrentDictionary<ulong, GuildVoice> voices = new();
    private readonly ConcurrentDictionary<ulong, SemaphoreSlim> gates = new();
    private ITimer? timer;

    public SoundpadVoiceState State(ulong guildId)
    {
        if (!voices.TryGetValue(guildId, out var voice))
            return new SoundpadVoiceState(null, null, null, [], null, 0);
        return new SoundpadVoiceState(voice.ChannelId, discord.GetGuild(guildId)?.GetVoiceChannel(voice.ChannelId)?.Name, voice.Playing,
            voice.Next(), voice.Since, PeopleIn(guildId, voice.ChannelId));
    }

    public ulong? MemberChannel(ulong guildId, ulong userId) => discord.GetGuild(guildId)?.GetUser(userId)?.VoiceChannel?.Id;

    public int PeopleIn(ulong guildId, ulong channelId) =>
        discord.GetGuild(guildId)?.GetVoiceChannel(channelId)?.ConnectedUsers.Count(user => !user.IsBot) ?? 0;

    public async Task<string?> JoinAsync(ulong guildId, ulong channelId, CancellationToken cancellationToken = default)
    {
        if (discord.GetGuild(guildId) is not { } guild || guild.GetVoiceChannel(channelId) is not { } channel)
            return "channel not found";
        var permissions = guild.CurrentUser.GetPermissions(channel);
        if (!permissions.Connect || !permissions.Speak)
            return "no Connect or Speak permission";
        var gate = gates.GetOrAdd(guildId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (voices.TryGetValue(guildId, out var current) && current.ChannelId == channelId && current.Session.Connected)
                return null;
            await DropAsync(guildId);
            IVoiceSession session;
            try
            {
                session = await link.ConnectAsync(channel, cancellationToken);
            }
            catch (Exception error) when (error is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
            {
                LogJoinFailed(logger, error, channelId, guildId);
                return error.GetType().Name + ": " + error.Message;
            }
            var voice = new GuildVoice(guildId, channelId, session, clock.GetUtcNow());
            voices[guildId] = voice;
            voice.Loop = Task.Run(() => PlayLoopAsync(voice), CancellationToken.None);
            LogJoined(logger, channelId, guildId);
            hub.Refresh(guildId, "soundpad");
            return null;
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task LeaveAsync(ulong guildId, CancellationToken cancellationToken = default)
    {
        var gate = gates.GetOrAdd(guildId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(cancellationToken);
        try { await DropAsync(guildId); }
        finally { gate.Release(); }
    }

    public bool Enqueue(ulong guildId, QueuedSound sound, int queueSize)
    {
        if (!voices.TryGetValue(guildId, out var voice) || !voice.Session.Connected)
            return false;
        lock (voice)
        {
            if (voice.Waiting.Count >= queueSize || !voice.Queue.Writer.TryWrite(sound))
                return false;
            voice.Waiting.Enqueue(sound);
            return true;
        }
    }

    public async Task<IReadOnlyList<VoiceCheck>> TestAsync(ulong guildId, ulong channelId, CancellationToken cancellationToken = default)
    {
        var checks = new List<VoiceCheck>
        {
            Native("opus"),
            Native("libsodium"),
            Dave(),
            new("DAVE", socketConfig.EnableVoiceDaveEncryption == true, socketConfig.EnableVoiceDaveEncryption == true ? null : "EnableVoiceDaveEncryption is off"),
            new("ffmpeg", await codec.AvailableAsync(cancellationToken), null)
        };
        bool wasHere = voices.ContainsKey(guildId);
        string? joined = await JoinAsync(guildId, channelId, cancellationToken);
        checks.Add(new VoiceCheck("join", joined is null, joined));
        if (joined is null && voices.TryGetValue(guildId, out var voice))
        {
            try
            {
                await voice.Session.PlayAsync(Beep(), cancellationToken);
                checks.Add(new VoiceCheck("play", true, null));
            }
            catch (Exception error)
            {
                LogTestFailed(logger, error, guildId);
                checks.Add(new VoiceCheck("play", false, error.GetType().Name + ": " + error.Message));
            }
            if (!wasHere)
                await LeaveAsync(guildId, cancellationToken);
        }
        return checks;
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        discord.Ready += OnReadyAsync;
        timer = clock.CreateTimer(_ => _ = CheckAsync(), null, CheckEvery, CheckEvery);
        return Task.CompletedTask;
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        discord.Ready -= OnReadyAsync;
        timer?.Dispose();
        foreach (ulong guildId in voices.Keys.ToArray())
            await DropAsync(guildId);
    }

    public void Dispose() => timer?.Dispose();

    /// <summary>After a (re)connect, servers that keep the bot in a channel get it back there.</summary>
    private Task OnReadyAsync()
    {
        _ = Task.Run(async () =>
        {
            try
            {
                foreach (var settings in await store.ListStayingAsync())
                    if (!voices.ContainsKey(settings.GuildId) && PeopleIn(settings.GuildId, settings.LastChannelId) >= (settings.LeaveWhenAlone ? 1 : 0))
                        await JoinAsync(settings.GuildId, settings.LastChannelId);
            }
            catch (Exception error)
            {
                LogRejoinFailed(logger, error);
            }
        });
        return Task.CompletedTask;
    }

    private async Task CheckAsync()
    {
        foreach (var voice in voices.Values.ToArray())
        {
            try
            {
                var settings = await store.GetSettingsAsync(voice.GuildId);
                var now = clock.GetUtcNow();
                bool idle = !settings.StayInChannel && voice.Playing is null && voice.Queue.Reader.Count == 0
                    && now - voice.LastSound > TimeSpan.FromMinutes(settings.IdleMinutes);
                bool alone = settings.LeaveWhenAlone && PeopleIn(voice.GuildId, voice.ChannelId) == 0;
                if (idle || alone || !settings.Enabled || !voice.Session.Connected)
                {
                    LogLeaving(logger, voice.GuildId, !voice.Session.Connected ? "disconnected" : !settings.Enabled ? "turned off" : alone ? "alone" : "idle");
                    await LeaveAsync(voice.GuildId);
                    if (!settings.StayInChannel || !voice.Session.Connected)
                        await store.SetLastChannelAsync(voice.GuildId, 0);
                }
            }
            catch (Exception error)
            {
                LogCheckFailed(logger, error, voice.GuildId);
            }
        }
    }

    private async Task PlayLoopAsync(GuildVoice voice)
    {
        try
        {
            await foreach (var sound in voice.Queue.Reader.ReadAllAsync(voice.Stop.Token))
            {
                lock (voice)
                {
                    voice.Waiting.TryDequeue(out _);
                    voice.Playing = sound;
                }
                hub.Refresh(voice.GuildId, "soundpad");
                try
                {
                    var audio = await store.AudioAsync(voice.GuildId, sound.SoundId, voice.Stop.Token) ?? throw new InvalidOperationException("The sound was deleted.");
                    var pcm = await codec.DecodeAsync(audio, voice.Stop.Token);
                    if (pcm.Length == 0)
                        throw new InvalidOperationException("The sound couldn't be decoded.");
                    Scale(pcm, sound.Volume);
                    await voice.Session.PlayAsync(pcm, voice.Stop.Token);
                }
                catch (Exception error) when (error is not OperationCanceledException)
                {
                    LogPlayFailed(logger, error, sound.Name, voice.GuildId);
                    await RefundAsync(voice.GuildId, sound);
                }
                finally
                {
                    voice.Playing = null;
                    voice.LastSound = clock.GetUtcNow();
                    // The next sound tells about itself.
                    if (voice.Next().Length == 0)
                        hub.Refresh(voice.GuildId, "soundpad");
                }
            }
        }
        catch (OperationCanceledException)
        {
        }
        // Whatever was still waiting when the bot left is paid back.
        while (voice.Queue.Reader.TryRead(out var left))
            await RefundAsync(voice.GuildId, left);
    }

    private async Task RefundAsync(ulong guildId, QueuedSound sound)
    {
        try
        {
            using var scope = scopes.CreateScope();
            await scope.ServiceProvider.GetRequiredService<ISender>().Send(new RefundSoundCommand(guildId, sound));
        }
        catch (Exception error)
        {
            LogRefundFailed(logger, error, sound.Name, guildId);
        }
    }

    private async Task DropAsync(ulong guildId)
    {
        if (!voices.TryRemove(guildId, out var voice))
            return;
        voice.Queue.Writer.TryComplete();
        await voice.Stop.CancelAsync();
        if (voice.Loop is not null)
            await voice.Loop;
        await voice.Session.DisposeAsync();
        voice.Stop.Dispose();
        hub.Refresh(guildId, "soundpad");
    }

    /// <summary>Changes the loudness of 16-bit PCM in place (100 = as it is).</summary>
    internal static void Scale(byte[] pcm, int volume)
    {
        if (volume == 100)
            return;
        var samples = MemoryMarshal.Cast<byte, short>(pcm.AsSpan(0, pcm.Length & ~1));
        double factor = volume / 100.0;
        for (int i = 0; i < samples.Length; i++)
            samples[i] = (short)Math.Clamp(samples[i] * factor, short.MinValue, short.MaxValue);
    }

    /// <summary>Under a second of a soft 440 Hz tone, for the voice test.</summary>
    internal static byte[] Beep()
    {
        const int rate = 48_000, frames = rate * 4 / 5;
        var pcm = new byte[frames * 4];
        var samples = MemoryMarshal.Cast<byte, short>(pcm.AsSpan());
        for (int i = 0; i < frames; i++)
        {
            double fade = Math.Min(1, Math.Min(i, frames - i) / (rate * 0.05));
            short value = (short)(Math.Sin(2 * Math.PI * 440 * i / rate) * 8000 * fade);
            samples[2 * i] = value;
            samples[2 * i + 1] = value;
        }
        return pcm;
    }

    private static VoiceCheck Native(string name)
    {
        if (NativeLibrary.TryLoad(name, typeof(DiscordSocketClient).Assembly, DllImportSearchPath.AssemblyDirectory | DllImportSearchPath.SafeDirectories, out var handle))
        {
            NativeLibrary.Free(handle);
            return new VoiceCheck(name, true, null);
        }
        return new VoiceCheck(name, false, "not found next to the app");
    }

    private static VoiceCheck Dave()
    {
        try
        {
            return new VoiceCheck("libdave", Discord.LibDave.Dave.CheckAvailability(), null);
        }
        catch (Exception error)
        {
            return new VoiceCheck("libdave", false, error.GetType().Name);
        }
    }

    /// <summary>Whether libdave can be used here (for turning DAVE on at startup).</summary>
    public static bool DaveAvailable()
    {
        try { return Discord.LibDave.Dave.CheckAvailability(); }
        catch (Exception) { return false; }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The soundpad couldn't join voice channel {Channel} in server {Guild}.")]
    private static partial void LogJoinFailed(ILogger logger, Exception error, ulong channel, ulong guild);
    [LoggerMessage(Level = LogLevel.Information, Message = "The soundpad joined voice channel {Channel} in server {Guild}.")]
    private static partial void LogJoined(ILogger logger, ulong channel, ulong guild);
    [LoggerMessage(Level = LogLevel.Warning, Message = "The soundpad voice test couldn't play in server {Guild}.")]
    private static partial void LogTestFailed(ILogger logger, Exception error, ulong guild);
    [LoggerMessage(Level = LogLevel.Warning, Message = "The soundpad couldn't go back to its voice channels.")]
    private static partial void LogRejoinFailed(ILogger logger, Exception error);
    [LoggerMessage(Level = LogLevel.Information, Message = "The soundpad leaves voice in server {Guild} ({Why}).")]
    private static partial void LogLeaving(ILogger logger, ulong guild, string why);
    [LoggerMessage(Level = LogLevel.Warning, Message = "The soundpad check failed for server {Guild}.")]
    private static partial void LogCheckFailed(ILogger logger, Exception error, ulong guild);
    [LoggerMessage(Level = LogLevel.Warning, Message = "Sound {Sound} couldn't be played in server {Guild}; the coins go back.")]
    private static partial void LogPlayFailed(ILogger logger, Exception error, string sound, ulong guild);
    [LoggerMessage(Level = LogLevel.Error, Message = "Couldn't give back the coins for sound {Sound} in server {Guild}.")]
    private static partial void LogRefundFailed(ILogger logger, Exception error, string sound, ulong guild);

    private sealed class GuildVoice(ulong guildId, ulong channelId, IVoiceSession session, DateTimeOffset since)
    {
        public ulong GuildId { get; } = guildId;
        public ulong ChannelId { get; } = channelId;
        public IVoiceSession Session { get; } = session;
        public DateTimeOffset Since { get; } = since;
        public DateTimeOffset LastSound { get; set; } = since;
        public volatile QueuedSound? Playing;

        /// <summary>The same sounds as in <see cref="Queue"/>, which can't be looked through; changed under a lock on this object.</summary>
        public Queue<QueuedSound> Waiting { get; } = new();

        public QueuedSound[] Next()
        {
            lock (this)
                return Waiting.ToArray();
        }

        public System.Threading.Channels.Channel<QueuedSound> Queue { get; } = System.Threading.Channels.Channel.CreateUnbounded<QueuedSound>();
        public CancellationTokenSource Stop { get; } = new();
        public Task? Loop { get; set; }
    }
}
