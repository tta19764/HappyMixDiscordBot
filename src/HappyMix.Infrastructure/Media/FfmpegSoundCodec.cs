using System.Diagnostics;
using HappyMix.Application.Abstractions.Soundpad;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Media;

/// <summary>
/// Soundpad audio through ffmpeg: uploads become Ogg Opus (cut to the server's longest clip, loudness evened out) and
/// sounds are decoded to the 48 kHz 16-bit stereo PCM Discord voice takes. ffmpeg comes with the Docker image.
/// </summary>
internal sealed partial class FfmpegSoundCodec(ILogger<FfmpegSoundCodec> logger) : ISoundCodec
{
    private const int BytesPerSecond = 48_000 * 2 * 2;
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private bool? available;

    public async Task<bool> AvailableAsync(CancellationToken cancellationToken = default)
    {
        if (available is { } known)
            return known;
        try
        {
            var (code, _) = await RunAsync(["-hide_banner", "-version"], null, cancellationToken);
            available = code == 0;
        }
        catch (Exception error) when (error is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            available = false;
        }
        return available.Value;
    }

    public async Task<ConvertedSound?> ConvertAsync(byte[] file, int maxSeconds, SoundCut? cut = null, CancellationToken cancellationToken = default)
    {
        // A file on disk, not a pipe: MP4 and MOV videos often keep their index at the end, which ffmpeg can't seek to in a pipe.
        string path = Path.Combine(Path.GetTempPath(), "happymix-sound-" + Guid.NewGuid().ToString("N"));
        int keepMs = maxSeconds * 1000;
        if (cut is { EndMs: > 0 })
            keepMs = Math.Min(keepMs, cut.EndMs - cut.StartMs);
        byte[] audio;
        int code;
        try
        {
            await File.WriteAllBytesAsync(path, file, cancellationToken);
            (code, audio) = await RunAsync(["-hide_banner", "-loglevel", "error", "-ss", Seconds(cut?.StartMs ?? 0), "-i", path, "-t", Seconds(keepMs),
                "-vn", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ac", "2", "-ar", "48000", "-c:a", "libopus", "-b:a", "96k", "-f", "ogg", "pipe:1"], null, cancellationToken);
        }
        finally
        {
            File.Delete(path);
        }
        if (code != 0 || audio.Length == 0)
            return null;
        var pcm = await DecodeAsync(audio, cancellationToken);
        return pcm.Length == 0 ? null : new ConvertedSound(audio, (int)(pcm.LongLength * 1000 / BytesPerSecond));
    }

    private static string Seconds(int ms) => (ms / 1000.0).ToString("0.###", System.Globalization.CultureInfo.InvariantCulture);

    public async Task<byte[]> DecodeAsync(byte[] audio, CancellationToken cancellationToken = default)
    {
        var (code, pcm) = await RunAsync(["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ac", "2", "-ar", "48000", "-f", "s16le", "pipe:1"], audio, cancellationToken);
        return code == 0 ? pcm : [];
    }

    private async Task<(int Code, byte[] Output)> RunAsync(string[] arguments, byte[]? input, CancellationToken cancellationToken)
    {
        var start = new ProcessStartInfo("ffmpeg") { RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (string argument in arguments)
            start.ArgumentList.Add(argument);
        using var process = Process.Start(start) ?? throw new InvalidOperationException("ffmpeg didn't start.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(Timeout);
        try
        {
            var output = new MemoryStream();
            var reading = process.StandardOutput.BaseStream.CopyToAsync(output, timeout.Token);
            var errors = process.StandardError.ReadToEndAsync(timeout.Token);
            if (input is not null)
            {
                try { await process.StandardInput.BaseStream.WriteAsync(input, timeout.Token); }
                catch (IOException) { } // ffmpeg stopped reading (bad input or -t reached)
            }
            process.StandardInput.Close();
            await reading;
            string error = await errors;
            await process.WaitForExitAsync(timeout.Token);
            if (process.ExitCode != 0)
                LogExited(logger, process.ExitCode, error.Length > 500 ? error[..500] : error);
            return (process.ExitCode, output.ToArray());
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            try { process.Kill(true); } catch (InvalidOperationException) { }
            LogTimeout(logger, Timeout.TotalSeconds);
            return (-1, []);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "ffmpeg exited with {Code}: {Error}")]
    private static partial void LogExited(ILogger logger, int code, string error);

    [LoggerMessage(Level = LogLevel.Warning, Message = "ffmpeg took longer than {Seconds} s and was stopped.")]
    private static partial void LogTimeout(ILogger logger, double seconds);
}
