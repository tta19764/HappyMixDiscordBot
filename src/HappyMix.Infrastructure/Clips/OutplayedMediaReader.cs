using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Headers;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Clips;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Clips;

/// <summary>
/// Reads an Outplayed clip page's og:video and og:image tags, and the clip's length from its MP4 (a few small range
/// requests, never the whole video). Only files on outplayed.tv are kept, so the dashboard plays nothing from anywhere else.
/// </summary>
internal sealed partial class OutplayedMediaReader(IHttpClientFactory clients, ILogger<OutplayedMediaReader> logger) : IOutplayedMedia
{
    public const string HttpClientName = "Outplayed";
    private const int MaxBoxes = 32, MaxMovieHeader = 4 * 1024 * 1024;

    public async Task<OutplayedMedia?> GetAsync(string url, CancellationToken cancellationToken = default)
    {
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            var media = Parse(await client.GetStringAsync(url, cancellationToken));
            return media.VideoUrl is { } video ? media with { LengthSeconds = await LengthAsync(client, video, cancellationToken) } : media;
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
        {
            LogFailed(logger, url, error.Message);
            return null;
        }
    }

    public async Task<ClipCheck> CheckAsync(string url, bool withLength, CancellationToken cancellationToken = default)
    {
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            using var page = await client.GetAsync(url, cancellationToken);
            if (Missing(page.StatusCode))
                return new(ClipReach.Missing);
            if (!page.IsSuccessStatusCode)
                return new(ClipReach.Unknown);
            var media = Parse(await page.Content.ReadAsStringAsync(cancellationToken));
            if (media.VideoUrl is { } video)
            {
                // One byte of the video: its file is checked without downloading it.
                using var request = new HttpRequestMessage(HttpMethod.Get, video);
                request.Headers.Range = new RangeHeaderValue(0, 0);
                using var file = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
                // Outplayed's file storage answers 403 for a file that isn't there.
                if (Missing(file.StatusCode) || file.StatusCode == HttpStatusCode.Forbidden)
                    return new(ClipReach.Missing);
                if (!file.IsSuccessStatusCode)
                    return new(ClipReach.Unknown);
                if (withLength)
                    media = media with { LengthSeconds = await LengthAsync(client, video, cancellationToken) };
            }
            return new(ClipReach.Reachable, media);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            LogFailed(logger, url, error.Message);
            return new(ClipReach.Unknown);
        }
    }

    /// <summary>Outplayed's answer for a clip page or file that was deleted.</summary>
    internal static bool Missing(HttpStatusCode status) => status is HttpStatusCode.NotFound or HttpStatusCode.Gone;

    /// <summary>The clip's MP4 and picture from the page's meta tags; each null when missing or not on outplayed.tv.</summary>
    internal static OutplayedMedia Parse(string html)
    {
        string? Meta(string property)
        {
            foreach (Match tag in MetaTag().Matches(html))
                if (string.Equals(tag.Groups["name"].Value, property, StringComparison.OrdinalIgnoreCase))
                    return OnOutplayed(WebUtility.HtmlDecode(tag.Groups["content"].Value));
            return null;
        }
        return new(Meta("og:video:secure_url") ?? Meta("og:video:url") ?? Meta("og:video"), Meta("og:image"));
    }

    internal static string? OnOutplayed(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
            && (uri.Host == "outplayed.tv" || uri.Host.EndsWith(".outplayed.tv", StringComparison.OrdinalIgnoreCase))
            ? uri.AbsoluteUri : null;

    /// <summary>
    /// Walks the MP4's top-level boxes by their headers to the movie header (moov, often at the end) and reads the length
    /// from it. Null when the server doesn't answer range requests or the file isn't laid out as expected.
    /// </summary>
    private static async Task<int?> LengthAsync(HttpClient client, string video, CancellationToken cancellationToken)
    {
        long offset = 0;
        for (int box = 0; box < MaxBoxes; box++)
        {
            if (await RangeAsync(client, video, offset, 16, cancellationToken) is not { Length: >= 8 } head)
                return null;
            long size = BinaryPrimitives.ReadUInt32BigEndian(head);
            bool movie = head.AsSpan(4, 4).SequenceEqual("moov"u8);
            if (size == 1)
            {
                if (head.Length < 16)
                    return null;
                size = (long)BinaryPrimitives.ReadUInt64BigEndian(head.AsSpan(8));
            }
            if (size < 8)
                return null;
            if (movie)
                return await RangeAsync(client, video, offset, (int)Math.Min(size, MaxMovieHeader), cancellationToken) is { } header ? MovieLength(header) : null;
            offset += size;
        }
        return null;
    }

    private static async Task<byte[]?> RangeAsync(HttpClient client, string url, long from, int length, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.Range = new RangeHeaderValue(from, from + length - 1);
        using var answer = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        // A whole-file answer (no range support) isn't read: clips are tens of megabytes.
        return answer.StatusCode == HttpStatusCode.PartialContent ? await answer.Content.ReadAsByteArrayAsync(cancellationToken) : null;
    }

    /// <summary>Seconds from the movie header box (mvhd): duration ÷ time scale, version 0 (32-bit) or 1 (64-bit).</summary>
    internal static int? MovieLength(ReadOnlySpan<byte> movie)
    {
        int at = movie.IndexOf("mvhd"u8);
        if (at < 4 || at + 36 > movie.Length)
            return null;
        var body = movie[(at + 4)..];
        bool wide = body[0] == 1;
        uint scale = BinaryPrimitives.ReadUInt32BigEndian(body[(wide ? 20 : 12)..]);
        ulong duration = wide ? BinaryPrimitives.ReadUInt64BigEndian(body[24..]) : BinaryPrimitives.ReadUInt32BigEndian(body[16..]);
        return scale == 0 ? null : (int)Math.Round((double)duration / scale);
    }

    [GeneratedRegex(@"<meta\s+(?:property|name)=[""'](?<name>[^""']+)[""']\s+content=[""'](?<content>[^""']*)[""']", RegexOptions.IgnoreCase)]
    private static partial Regex MetaTag();

    [LoggerMessage(Level = LogLevel.Information, Message = "Couldn't read the Outplayed clip {Url}: {Reason}")]
    private static partial void LogFailed(ILogger logger, string url, string reason);
}
