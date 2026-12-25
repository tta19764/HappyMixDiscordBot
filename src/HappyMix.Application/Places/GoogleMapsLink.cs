using System.Text.RegularExpressions;

namespace HappyMix.Application.Places;

/// <summary>Tells Google Maps' own links from others: everyone on the server opens the link of a place.</summary>
public static partial class GoogleMapsLink
{
    public const int MaxLength = 2000;

    /// <summary>The link when it leads to Google Maps, otherwise null. Google's other pages can lead anywhere.</summary>
    public static string? Checked(string? link) =>
        link is { Length: > 0 and <= MaxLength } && Uri.TryCreate(link, UriKind.Absolute, out var address) && IsGoogle(address) && IsMap(address) ? address.AbsoluteUri : null;

    public static bool IsGoogle(Uri address) =>
        address.Scheme == Uri.UriSchemeHttps && address.IsDefaultPort && address.UserInfo.Length == 0 &&
        (address.Host is "maps.app.goo.gl" or "goo.gl" or "g.co" || GoogleHost().IsMatch(address.Host));

    private static bool IsMap(Uri address) =>
        address.Host == "maps.app.goo.gl" || address.AbsolutePath == "/maps" || address.AbsolutePath.StartsWith("/maps/", StringComparison.Ordinal)
        || address.Host.StartsWith("maps.", StringComparison.Ordinal) && address.AbsolutePath == "/";

    [GeneratedRegex(@"^(www\.|maps\.|consent\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$")]
    private static partial Regex GoogleHost();
}
