using System.Collections.Concurrent;
using System.Net;
using Discord;
using Discord.WebSocket;
using HappyMix.Application.Abstractions.Utility;

namespace HappyMix.Bot.Services;

/// <summary>Whether a video link still works: <see cref="Unknown"/> when the site didn't say (rate limit, login wall).</summary>
public enum LinkState { Alive, Dead, Unknown }

/// <summary>A checked link: its state and, for TikTok short links, the resolved video id.</summary>
public sealed record LinkCheck(LinkState State, string Key);

/// <summary>
/// The CS2 utility library: checks links, adds videos (with their position names) from Discord or the dashboard, and
/// scans a category's map channels for old links. Dead links are never saved; links a site wouldn't answer for are kept.
/// </summary>
public sealed partial class UtilityLibrary(IUtilityStore store, IHttpClientFactory clients, DiscordSocketClient discord, ILogger<UtilityLibrary> logger) : IUtilityLibrary
{
    public const string HttpClientName = "UtilityLinks";
    private static readonly TimeSpan Pause = TimeSpan.FromMilliseconds(400);
    private readonly ConcurrentDictionary<ulong, UtilityScanReport> _scans = new();

    /// <summary>Asks the video's site whether it still exists. TikTok short links are resolved to their video id.</summary>
    public async Task<LinkCheck> CheckAsync(ClipLink link, CancellationToken ct)
    {
        try
        {
            var client = clients.CreateClient(HttpClientName);
            if (link.Provider == ClipProvider.TikTok)
            {
                if (!link.NeedsResolving)
                    return new LinkCheck(LinkState.Unknown, link.Key); // TikTok answers the same for missing full links
                using var response = await client.GetAsync(link.Url, HttpCompletionOption.ResponseHeadersRead, ct);
                if (response.StatusCode == HttpStatusCode.NotFound)
                    return new LinkCheck(LinkState.Dead, link.Key);
                if ((int)response.StatusCode is >= 300 and < 400 && response.Headers.Location is { } location)
                    return ClipLinks.Parse(new Uri(new Uri(link.Url), location).ToString()) is { NeedsResolving: false } video
                        ? new LinkCheck(LinkState.Alive, video.Key) : new LinkCheck(LinkState.Dead, link.Key);
                return new LinkCheck(LinkState.Unknown, link.Key);
            }
            using var page = await client.GetAsync($"https://www.instagram.com/reel/{link.Key}/embed/", ct);
            if (page.StatusCode == HttpStatusCode.NotFound)
                return new LinkCheck(LinkState.Dead, link.Key);
            if (!page.IsSuccessStatusCode)
                return new LinkCheck(LinkState.Unknown, link.Key);
            string html = await page.Content.ReadAsStringAsync(ct);
            return new LinkCheck(html.Contains("EmbedBrokenMedia", StringComparison.Ordinal) ? LinkState.Dead
                : html.Contains("display_url", StringComparison.Ordinal) || html.Contains("video_url", StringComparison.Ordinal) ? LinkState.Alive
                : LinkState.Unknown, link.Key);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            return new LinkCheck(LinkState.Unknown, link.Key);
        }
    }

    /// <summary>
    /// Adds one video with its lineup. A video that is here already gets one more. New position names are remembered for the map, so they show in the lists next time.
    /// </summary>
    public async Task<(AddOutcome Outcome, UtilityClip? Clip)> AddAsync(ulong guildId, ulong userId, string url, string map, UtilitySide? side,
        UtilityKind? kind, string? landing, string? throwFrom, int? startsAt, CancellationToken ct)
    {
        if (ClipLinks.Parse(url) is not { } link)
            return (AddOutcome.NotAVideo, null);
        string mapId = UtilityMaps.IdFor(map);
        landing = UtilityMaps.CleanPosition(landing);
        throwFrom = UtilityMaps.CleanPosition(throwFrom);
        if (mapId.Length == 0 || side is null || kind is null || landing is null)
            return (AddOutcome.MissingDetails, null);
        if ((await store.ListAsync(guildId, ct)).FirstOrDefault(clip => clip.Provider == link.Provider && (clip.VideoKey == link.Key || clip.Url == link.Url)) is { } known)
        {
            var another = known.Another(mapId, side.Value, kind.Value, landing, throwFrom, startsAt, userId);
            return await SaveAsync(another, userId, ct) ? (AddOutcome.Added, another) : (AddOutcome.Duplicate, null);
        }
        var check = await CheckAsync(link, ct);
        if (check.State == LinkState.Dead)
            return (AddOutcome.Dead, null);
        var clip = new UtilityClip(Guid.NewGuid(), guildId, link.Provider, check.Key, link.Url, mapId, side, kind, landing, throwFrom, null, null,
            userId, DateTimeOffset.UtcNow) { StartsAt = startsAt };
        return await SaveAsync(clip, userId, ct) ? (AddOutcome.Added, clip) : (AddOutcome.Duplicate, null);
    }

    public async Task<AddOutcome> AddToAsync(UtilityClip clip, ulong userId, string map, UtilitySide? side, UtilityKind? kind, string? landing, string? throwFrom,
        int? startsAt, CancellationToken ct)
    {
        string mapId = UtilityMaps.IdFor(map);
        if (mapId.Length == 0 || side is not { } forSide || kind is not { } grenade || UtilityMaps.CleanPosition(landing) is not { } lands)
            return AddOutcome.MissingDetails;
        return await SaveAsync(clip.Another(mapId, forSide, grenade, lands, UtilityMaps.CleanPosition(throwFrom), startsAt, userId), userId, ct)
            ? AddOutcome.Added : AddOutcome.Duplicate;
    }

    private async Task<bool> SaveAsync(UtilityClip clip, ulong userId, CancellationToken ct)
    {
        if (!await store.AddAsync(clip, ct))
            return false;
        await RememberPositionsAsync(clip.GuildId, clip.Map, userId, ct, clip.Landing, clip.ThrowFrom);
        return true;
    }

    /// <summary>Sets a lineup's details (sorting a scanned video, or fixing a lineup) and remembers new position names.</summary>
    public async Task<bool> UpdateAsync(ulong guildId, ulong userId, Guid id, string map, UtilitySide? side, UtilityKind? kind, string? landing,
        string? throwFrom, int? startsAt, CancellationToken ct)
    {
        string mapId = UtilityMaps.IdFor(map);
        landing = UtilityMaps.CleanPosition(landing);
        throwFrom = UtilityMaps.CleanPosition(throwFrom);
        if (mapId.Length == 0 || side is not { } forSide || kind is not { } grenade || landing is null
            || !await store.UpdateAsync(guildId, id, mapId, forSide, grenade, landing, throwFrom, startsAt, userId, ct))
            return false;
        await RememberPositionsAsync(guildId, mapId, userId, ct, landing, throwFrom);
        return true;
    }

    private async Task RememberPositionsAsync(ulong guildId, string map, ulong userId, CancellationToken ct, params string?[] names)
    {
        var known = UtilityMaps.PositionsFor(map, await store.PositionsAsync(guildId, ct));
        foreach (string name in names.OfType<string>().Where(name => !known.Contains(UtilityMaps.CurrentName(map, name), StringComparer.OrdinalIgnoreCase)))
            await store.AddPositionAsync(guildId, map, name, userId, ct);
    }

    /// <summary>The last or running scan of a server, if any since the bot started.</summary>
    public UtilityScanReport? ScanFor(ulong guildId) => _scans.GetValueOrDefault(guildId);

    /// <summary>The server's map channels by channel id, kept in memory until they're changed.</summary>
    public async Task<IReadOnlyDictionary<ulong, string>> ChannelsAsync(ulong guildId, CancellationToken ct)
    {
        if (_channels.TryGetValue(guildId, out var known))
            return known;
        var loaded = (await store.ChannelsAsync(guildId, ct)).ToDictionary(channel => channel.ChannelId, channel => channel.Map);
        _channels[guildId] = loaded;
        return loaded;
    }

    public async Task SetChannelsAsync(ulong guildId, IReadOnlyCollection<UtilityChannel> channels, CancellationToken ct)
    {
        await store.SetChannelsAsync(guildId, channels, ct);
        _channels.TryRemove(guildId, out _);
    }

    /// <summary>The map of a channel set as a map channel, or null.</summary>
    public async Task<string?> MapForChannelAsync(ulong guildId, ulong channelId, CancellationToken ct) =>
        (await ChannelsAsync(guildId, ct)).GetValueOrDefault(channelId);

    private readonly ConcurrentDictionary<ulong, IReadOnlyDictionary<ulong, string>> _channels = new();

    /// <summary>
    /// Starts reading the server's map channels in the background; false when none are set or a scan is already running.
    /// Each channel's videos get the channel's map.
    /// </summary>
    public async Task<bool> StartScanAsync(ulong guildId, ulong userId, CancellationToken ct)
    {
        var channels = await ChannelsAsync(guildId, ct);
        if (channels.Count == 0 || (_scans.TryGetValue(guildId, out var current) && current.Running))
            return false;
        var started = new UtilityScanReport(0, 0, 0, 0, 0, 0, 0, true, DateTimeOffset.UtcNow);
        _scans[guildId] = started;
        _ = Task.Run(async () =>
        {
            try
            {
                await ScanAsync(guildId, channels, userId, started);
            }
            catch (Exception error) when (error is HttpRequestException or Discord.Net.HttpException or InvalidOperationException or TimeoutException)
            {
                LogScanFailed(logger, guildId, error.Message);
                _scans[guildId] = _scans[guildId] with { Running = false, Error = error.Message };
            }
        }, CancellationToken.None);
        return true;
    }

    private async Task ScanAsync(ulong guildId, IReadOnlyDictionary<ulong, string> channels, ulong userId, UtilityScanReport report)
    {
        var guild = discord.GetGuild(guildId) ?? throw new InvalidOperationException("The bot isn't in this server.");
        var seen = await SeenAsync(guildId);
        foreach (var (channelId, map) in channels)
        {
            if (guild.GetTextChannel(channelId) is not { } channel)
                continue;
            report = report with { Channels = report.Channels + 1 };
            var messages = await channel.GetMessagesAsync(5000).FlattenAsync();
            foreach (var message in messages.OrderBy(message => message.Timestamp))
            {
                report = report with { Messages = report.Messages + 1 };
                foreach (var link in ClipLinks.FindAll(message.Content).DistinctBy(link => link.Key))
                {
                    report = report with { Links = report.Links + 1 };
                    var (outcome, notChecked) = await ImportAsync(guildId, map, link, channel.Id, message.Id, message.Author?.Id ?? userId, message.Timestamp,
                        seen, CancellationToken.None);
                    report = outcome switch
                    {
                        AddOutcome.Added => report with { Added = report.Added + 1, Unknown = report.Unknown + (notChecked ? 1 : 0) },
                        AddOutcome.Dead => report with { Dead = report.Dead + 1 },
                        _ => report with { Known = report.Known + 1 }
                    };
                }
                _scans[guildId] = report;
            }
            _scans[guildId] = report;
        }
        _scans[guildId] = report with { Running = false };
        LogScanDone(logger, guildId, report.Added, report.Dead);
    }

    /// <summary>
    /// A message posted in a map channel: its working video links are added for that channel's map, waiting to be
    /// sorted. Returns how many were added.
    /// </summary>
    public async Task<int> ImportMessageAsync(ulong guildId, ulong channelId, IMessage message, CancellationToken ct)
    {
        if (await MapForChannelAsync(guildId, channelId, ct) is not { } map)
            return 0;
        var links = ClipLinks.FindAll(message.Content).DistinctBy(link => link.Key).ToArray();
        if (links.Length == 0)
            return 0;
        var seen = await SeenAsync(guildId);
        int added = 0;
        foreach (var link in links)
            if ((await ImportAsync(guildId, map, link, channelId, message.Id, message.Author.Id, message.Timestamp, seen, ct)).Outcome == AddOutcome.Added)
                added++;
        return added;
    }

    private async Task<HashSet<string>> SeenAsync(ulong guildId) =>
        new((await store.ListAsync(guildId, CancellationToken.None)).SelectMany(clip => new[] { clip.Provider + ":" + clip.VideoKey, clip.Url }),
            StringComparer.Ordinal);

    /// <summary>Checks and saves one found link unsorted, unless it's dead or already known (<paramref name="seen"/>).</summary>
    private async Task<(AddOutcome Outcome, bool Unchecked)> ImportAsync(ulong guildId, string map, ClipLink link, ulong channelId, ulong messageId,
        ulong authorId, DateTimeOffset at, HashSet<string> seen, CancellationToken ct)
    {
        if (seen.Contains(link.Provider + ":" + link.Key) || seen.Contains(link.Url))
            return (AddOutcome.Duplicate, false);
        var check = await CheckAsync(link, ct);
        await Task.Delay(Pause, ct);
        seen.Add(link.Url);
        if (check.State == LinkState.Dead)
            return (AddOutcome.Dead, false);
        bool added = seen.Add(link.Provider + ":" + check.Key) && await store.AddAsync(new UtilityClip(Guid.NewGuid(), guildId, link.Provider,
            check.Key, link.Url, map, null, null, null, null, channelId, messageId, authorId, at), ct);
        return (added ? AddOutcome.Added : AddOutcome.Duplicate, check.State == LinkState.Unknown);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Utility scan of server {GuildId} done: {Added} added, {Dead} dead links skipped")]
    private static partial void LogScanDone(ILogger logger, ulong guildId, int added, int dead);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Utility scan of server {GuildId} failed: {Reason}")]
    private static partial void LogScanFailed(ILogger logger, ulong guildId, string reason);
}
