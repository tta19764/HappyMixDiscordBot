using Discord.WebSocket;
using HappyMix.Application.Abstractions.Soundpad;
using HappyMix.Bot.Services;

namespace HappyMix.Bot.Preview;

/// <summary>
/// The preview's soundpad: "joining" a channel always works and a sound waits for its length, with no audio libraries
/// or ffmpeg. Uploads are kept as they are and counted as two seconds long.
/// </summary>
public sealed class PreviewVoice : IVoiceLink, ISoundCodec
{
    private const int BytesPerSecond = 48_000 * 2 * 2;

    public Task<IVoiceSession> ConnectAsync(SocketVoiceChannel channel, CancellationToken cancellationToken) => Task.FromResult<IVoiceSession>(new Session());

    public Task<bool> AvailableAsync(CancellationToken cancellationToken = default) => Task.FromResult(true);

    public Task<ConvertedSound?> ConvertAsync(byte[] file, int maxSeconds, SoundCut? cut = null, CancellationToken cancellationToken = default) =>
        Task.FromResult<ConvertedSound?>(new ConvertedSound(file, Math.Min(cut is { EndMs: > 0 } ? cut.EndMs - cut.StartMs : 2000, maxSeconds * 1000)));

    public Task<byte[]> DecodeAsync(byte[] audio, CancellationToken cancellationToken = default) => Task.FromResult(new byte[BytesPerSecond * 2]);

    private sealed class Session : IVoiceSession
    {
        public bool Connected { get; private set; } = true;

        public Task PlayAsync(byte[] pcm, CancellationToken cancellationToken) => Task.Delay(TimeSpan.FromSeconds(pcm.Length / (double)BytesPerSecond), cancellationToken);

        public ValueTask DisposeAsync()
        {
            Connected = false;
            return ValueTask.CompletedTask;
        }
    }
}
