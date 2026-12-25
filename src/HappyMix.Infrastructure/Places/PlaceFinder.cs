using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Places;
using Microsoft.Extensions.Logging;

namespace HappyMix.Infrastructure.Places;

/// <summary>
/// Google Maps links and coordinates are read here; short links are followed, only from one address of Google to another.
/// Names, addresses and links without a point are looked up in OpenStreetMap's Nominatim, which allows one question a
/// second and asks to keep the answers.
/// </summary>
internal sealed partial class PlaceFinder(IHttpClientFactory clients, TimeProvider clock, ILogger<PlaceFinder> logger) : IPlaceFinder, IDisposable
{
    public const string HttpClientName = "places";
    private const int MostRedirects = 5, MostKept = 500;
    private static readonly char[] NameEdges = [' ', ',', ';', '"', '«', '»', '“', '”', '„', '\t', '\r', '\n'];
    private static readonly TimeSpan Between = TimeSpan.FromSeconds(1.1);
    private readonly SemaphoreSlim gate = new(1);
    private readonly Dictionary<string, IReadOnlyList<FoundPlace>> kept = new(StringComparer.OrdinalIgnoreCase);
    private DateTimeOffset asked;

    public async Task<IReadOnlyList<FoundPlace>?> FindAsync(string text, string language, CancellationToken cancellationToken = default)
    {
        if (Point(text) is { } point)
            return [point];
        // Shared from the app, a link comes with the place's name before it.
        if (Address().Match(text) is not { Success: true } link)
            return await SearchAsync(text, language, cancellationToken);
        if (!Uri.TryCreate(link.Value, UriKind.Absolute, out var address) || !IsGoogle(address))
            return [];
        try
        {
            address = await FollowAsync(address, cancellationToken);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            LogLinkFailed(logger, exception);
            return null;
        }
        var (name, found) = Read(address);
        return found is not null ? [found] : name is null ? [] : await SearchAsync(name, language, cancellationToken);
    }

    /// <summary>The name and the point in a long Google Maps link; either may be missing.</summary>
    internal static (string? Name, FoundPlace? Found) Read(Uri address)
    {
        string path = Uri.UnescapeDataString(address.AbsolutePath);
        var query = address.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries).Select(part => part.Split('=', 2))
            .Where(part => part.Length == 2).GroupBy(part => part[0]).ToDictionary(group => group.Key, group => Uri.UnescapeDataString(group.First()[1].Replace('+', ' ')));
        string? name = NamePart().Match(address.AbsolutePath) is { Success: true } part ? Uri.UnescapeDataString(part.Groups[1].Value.Replace('+', ' ')).Trim() : null;
        string?[] asked = ["q", "query", "destination", "ll"];
        var values = asked.Select(key => query.GetValueOrDefault(key!)).OfType<string>().ToArray();
        name ??= values.FirstOrDefault(value => Point(value) is null);
        if (name is not null && Point(name) is { } inName)
            return (null, inName);
        // !3d…!4d… is the place itself; @… is only the middle of the map someone looked at.
        var found = Coordinates(PlacePoint().Match(path)) ?? values.Select(Point).FirstOrDefault(value => value is not null) ?? Coordinates(ViewPoint().Match(path));
        return (string.IsNullOrEmpty(name) ? null : name, found is null ? null : found with { Name = string.IsNullOrEmpty(name) ? null : name });
    }

    private static bool IsGoogle(Uri address) =>
        address.Scheme == Uri.UriSchemeHttps && address.IsDefaultPort &&
        (address.Host is "maps.app.goo.gl" or "goo.gl" or "g.co" || GoogleHost().IsMatch(address.Host));

    private async Task<Uri> FollowAsync(Uri address, CancellationToken cancellationToken)
    {
        var client = clients.CreateClient(HttpClientName);
        for (int step = 0; step < MostRedirects; step++)
        {
            // Google asks some visitors about cookies first; the page they wanted is in the address.
            if (address.Host.StartsWith("consent.", StringComparison.Ordinal) &&
                ContinuePart().Match(address.Query) is { Success: true } wanted && Uri.TryCreate(Uri.UnescapeDataString(wanted.Groups[1].Value), UriKind.Absolute, out var page) && IsGoogle(page))
                address = page;
            if (Read(address).Found is not null || address.Host.StartsWith("www.", StringComparison.Ordinal))
                break;
            using var response = await client.GetAsync(address, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            if (response.Headers.Location is not { } next)
                break;
            next = new Uri(address, next);
            if (!IsGoogle(next))
                break;
            address = next;
        }
        return address;
    }

    /// <summary>OpenStreetMap finds nothing for a name it doesn't know, even with the address next to it: then the address alone is asked.</summary>
    private async Task<IReadOnlyList<FoundPlace>?> SearchAsync(string text, string language, CancellationToken cancellationToken)
    {
        var found = await AskAsync(text, language, cancellationToken);
        foreach (var (name, address) in found is { Count: 0 } ? Split(text) : [])
        {
            found = await AskAsync(address, language, cancellationToken);
            if (found is not { Count: 0 })
                return found is null ? null : Apart(found).Select(place => place with { Name = name }).ToArray();
        }
        return found;
    }

    /// <summary>An address finds its house and every shop in it: one spot is enough, the house itself when it is among them.</summary>
    private static List<FoundPlace> Apart(IReadOnlyList<FoundPlace> found)
    {
        var kept = new List<FoundPlace>();
        // A thousandth of a degree is about 100 m.
        foreach (var place in found.OrderBy(place => place.Name is not null))
            if (kept.All(other => Math.Abs(other.Latitude - place.Latitude) > 0.001 || Math.Abs(other.Longitude - place.Longitude) > 0.0015))
                kept.Add(place);
        return kept;
    }

    /// <summary>
    /// The ways to read a text as a name and an address after it: a name in quotes, one before a word like "street", or one before the first comma.
    /// Without a house number there is no address, only a guess.
    /// </summary>
    internal static IReadOnlyList<(string Name, string Address)> Split(string text) =>
        new[] { QuotedName().Match(text), BeforeStreet().Match(text), BeforeComma().Match(text) }.Where(match => match.Success)
            .Select(match => (Name: match.Groups[1].Value.Trim(NameEdges), Address: match.Groups[2].Value.Trim(NameEdges)))
            .Where(part => part.Name.Any(char.IsLetter) && part.Address.Any(char.IsLetter) && part.Address.Any(char.IsDigit)).Distinct().ToArray();

    private async Task<IReadOnlyList<FoundPlace>?> AskAsync(string text, string language, CancellationToken cancellationToken)
    {
        string key = $"{language} {text}";
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (kept.TryGetValue(key, out var known))
                return known;
            if (asked + Between - clock.GetUtcNow() is { } wait && wait > TimeSpan.Zero)
                await Task.Delay(wait, clock, cancellationToken);
            asked = clock.GetUtcNow();
            var client = clients.CreateClient(HttpClientName);
            using var response = await client.GetAsync(
                new Uri($"https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language={language}&q={Uri.EscapeDataString(text)}"), cancellationToken);
            response.EnsureSuccessStatusCode();
            await using var body = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var answer = await JsonDocument.ParseAsync(body, cancellationToken: cancellationToken);
            var found = answer.RootElement.EnumerateArray().Select(item => new FoundPlace(
                Text(item, "name"), Text(item, "display_name"), Number(Text(item, "lat")!), Number(Text(item, "lon")!)))
                // A house and its entrance have the same address; one of them is enough.
                .DistinctBy(place => (place.Name, place.Address)).ToArray();
            if (kept.Count >= MostKept)
                kept.Clear();
            return kept[key] = found;
        }
        catch (Exception exception) when (exception is HttpRequestException or JsonException or FormatException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            LogSearchFailed(logger, exception);
            return null;
        }
        finally
        {
            gate.Release();
        }
    }

    public void Dispose() => gate.Dispose();

    private static FoundPlace? Point(string text) => Coordinates(OnlyPoint().Match(text));

    private static FoundPlace? Coordinates(Match match)
    {
        if (!match.Success)
            return null;
        var (latitude, longitude) = (Number(match.Groups[1].Value), Number(match.Groups[2].Value));
        return Math.Abs(latitude) <= 85 && Math.Abs(longitude) <= 180 ? new FoundPlace(null, null, latitude, longitude) : null;
    }

    private static string? Text(JsonElement item, string name) =>
        item.TryGetProperty(name, out var value) && value.GetString() is { Length: > 0 } text ? text : null;

    private static double Number(string value) => double.Parse(value, NumberStyles.Float, CultureInfo.InvariantCulture);

    [LoggerMessage(Level = LogLevel.Warning, Message = "A short Google Maps link couldn't be followed.")]
    private static partial void LogLinkFailed(ILogger logger, Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "OpenStreetMap's search didn't answer.")]
    private static partial void LogSearchFailed(ILogger logger, Exception exception);

    [GeneratedRegex(@"https?://\S+", RegexOptions.IgnoreCase)]
    private static partial Regex Address();

    [GeneratedRegex(@"^(www\.|maps\.|consent\.)?google\.(com|[a-z]{2}|com?\.[a-z]{2})$")]
    private static partial Regex GoogleHost();

    [GeneratedRegex(@"^\s*[""«“„]([^""«»“”„]+)[""»”“](.+)$", RegexOptions.Singleline)]
    private static partial Regex QuotedName();

    [GeneratedRegex(@"^(.+?[\s,""»”])((?:(?:вулиця|улица|проспект|бульвар|площа|площадь|провулок|переулок|шосе|шоссе|набережна|набережная|узвіз|майдан)\s+|(?:вул|ул|просп|пр|бул|пл|пров|пер|наб)\.\s*)\p{L}.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex BeforeStreet();

    [GeneratedRegex(@"^([^,]+),(.+)$", RegexOptions.Singleline)]
    private static partial Regex BeforeComma();

    [GeneratedRegex(@"[?&]continue=([^&]+)")]
    private static partial Regex ContinuePart();

    [GeneratedRegex(@"/maps/(?:place|search)/([^/@]+)")]
    private static partial Regex NamePart();

    [GeneratedRegex(@"!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)", RegexOptions.RightToLeft)]
    private static partial Regex PlacePoint();

    [GeneratedRegex(@"/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)")]
    private static partial Regex ViewPoint();

    [GeneratedRegex(@"^\s*(?:loc:)?\(?(-?\d{1,3}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)\)?\s*$")]
    private static partial Regex OnlyPoint();
}
