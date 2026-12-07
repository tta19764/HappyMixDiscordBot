using System.Net;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Clips;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Clips;

/// <summary>
/// Reads an Outplayed clip page's og:video and og:image tags. Only files on outplayed.tv are kept, so the dashboard
/// plays nothing from anywhere else.
/// </summary>
internal sealed partial class OutplayedMediaReader(IHttpClientFactory clients, ILogger<OutplayedMediaReader> logger) : IOutplayedMedia
{
    public const string HttpClientName = "Outplayed";

    public async Task<OutplayedMedia?> GetAsync(string url, CancellationToken cancellationToken = default)
    {
        try
        {
            using var client = clients.CreateClient(HttpClientName);
            string html = await client.GetStringAsync(url, cancellationToken);
            return Parse(html);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
        {
            LogFailed(logger, url, error.Message);
            return null;
        }
    }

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

    [GeneratedRegex(@"<meta\s+(?:property|name)=[""'](?<name>[^""']+)[""']\s+content=[""'](?<content>[^""']*)[""']", RegexOptions.IgnoreCase)]
    private static partial Regex MetaTag();

    [LoggerMessage(Level = LogLevel.Information, Message = "Couldn't read the Outplayed clip {Url}: {Reason}")]
    private static partial void LogFailed(ILogger logger, string url, string reason);
}
