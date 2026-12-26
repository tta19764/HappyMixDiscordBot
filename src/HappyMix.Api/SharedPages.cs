using System.Globalization;
using System.Text;
using System.Text.Encodings.Web;
using HappyMix.Application.Home;
using MediatR;
using Microsoft.Extensions.Caching.Memory;

namespace HappyMix.Api;

/// <summary>Shared profiles for people who aren't signed in. An answer is kept a minute, so a popular link doesn't ask Discord each time.</summary>
public sealed class SharedPages(ISender sender, IMemoryCache memory, IApiHost host)
{
    public const string Path = "/p";
    private static readonly TimeSpan KeptFor = TimeSpan.FromMinutes(1);

    internal async Task<SharedProfile?> FindAsync(string token, CancellationToken cancellationToken)
    {
        if (!ProfileShares.IsToken(token))
            return null;
        if (memory.TryGetValue(Key(token), out SharedProfile? known))
            return known;
        var found = (await sender.Send(new GetSharedProfileQuery(token, host.DefaultTimeZone), cancellationToken)).Value;
        // Made-up links aren't kept: anyone could fill the memory with them.
        if (found is not null)
            memory.Set(Key(token), found, KeptFor);
        return found;
    }

    /// <summary>The owner changed what the link shows, or turned it off.</summary>
    internal void Forget(string token) => memory.Remove(Key(token));

    /// <summary>The background's address for guests; null without one.</summary>
    internal static string? PictureOf(SharedProfile profile)
    {
        var card = profile.Card;
        string? version = card.Scene ?? card.PictureAt?.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        return card.Scene is null && card.Banner is { } banner ? banner : version is null ? null : $"/api/v1/shared/{profile.Share.Token}/picture?v={version}";
    }

    /// <summary>Puts the name, the ranks and the picture in the page, for the preview that Discord and others make of a link.</summary>
    internal string Describe(string html, SharedProfile profile, string site)
    {
        string? picture = PictureOf(profile);
        string? image = picture ?? profile.Person.AvatarUrl;
        if (image?.StartsWith('/') == true)
            image = site + image;
        var ranks = ProfileShares.Ranks(profile.Card, host.Translate, CultureInfo.CurrentUICulture).Where(rank => rank.Picture is not null).Select(rank => $"{rank.Game}: {rank.Rank}");
        var lines = new[] { profile.Card.About, string.Join(" · ", ProfileShares.Titles(profile.Card, host.Translate)), string.Join(" · ", ranks) };
        var tags = new StringBuilder();
        void Tag(string kind, string name, string? value)
        {
            if (!string.IsNullOrEmpty(value))
                tags.Append(CultureInfo.InvariantCulture, $"<meta {kind}=\"{name}\" content=\"{HtmlEncoder.Default.Encode(value)}\" />");
        }
        Tag("property", "og:site_name", profile.Server.Name);
        Tag("property", "og:title", profile.Person.Name);
        Tag("property", "og:description", string.Join("\n", lines.Where(line => !string.IsNullOrEmpty(line))));
        Tag("property", "og:image", image);
        Tag("name", "twitter:card", picture is null ? "summary" : "summary_large_image");
        html = html.Replace("<title>HappyMix</title>", $"<title>{HtmlEncoder.Default.Encode($"{profile.Person.Name} · {profile.Server.Name}")}</title>{tags}", StringComparison.Ordinal);
        return ProfileShares.Color(profile.Card) is { } color
            ? html.Replace("name=\"theme-color\" content=\"#121417\"", $"name=\"theme-color\" content=\"{HtmlEncoder.Default.Encode(color)}\"", StringComparison.Ordinal) : html;
    }

    private static string Key(string token) => "shared-profile:" + token;
}
