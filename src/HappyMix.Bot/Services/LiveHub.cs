using System.Collections.Concurrent;
using System.Threading.Channels;
using HappyMix.Application.Abstractions.Notifications;

namespace HappyMix.Bot.Services;

/// <summary>One open dashboard tab listening for live events in a server.</summary>
public sealed class LiveListener(ulong guildId, ulong userId, bool admin)
{
    public ulong GuildId { get; } = guildId;
    public ulong UserId { get; } = userId;
    public bool Admin { get; } = admin;

    /// <summary>Events waiting to be written: "notify" or "refresh:{topic}". Old ones are dropped when a tab falls behind.</summary>
    public Channel<string> Events { get; } = Channel.CreateBounded<string>(new BoundedChannelOptions(64) { FullMode = BoundedChannelFullMode.DropOldest });
}

/// <summary>
/// Pushes events to open dashboard tabs (server-sent events): a new notice for someone, or a part of a page to load again
/// (the join queue, who's in voice, an event's answers, a vote, the clips). Tabs reconnect on their own, and the first
/// thing each connection gets is the running version, so tabs open during a release reload into the new one.
/// </summary>
public sealed class LiveHub(TimeProvider? clock = null)
{
    private readonly TimeProvider time = clock ?? TimeProvider.System;
    private readonly ConcurrentDictionary<LiveListener, byte> listeners = new();
    private readonly Dictionary<(ulong Guild, string Topic), (DateTimeOffset Last, ITimer? Later)> recent = [];

    /// <summary>The running build: changes with every release, so an open tab knows to reload.</summary>
    public static string Version { get; } = typeof(LiveHub).Assembly.ManifestModule.ModuleVersionId.ToString("N")[..12];

    public int Count => listeners.Count;

    public LiveListener Join(ulong guildId, ulong userId, bool admin)
    {
        var listener = new LiveListener(guildId, userId, admin);
        listeners[listener] = 0;
        return listener;
    }

    public void Leave(LiveListener listener)
    {
        listeners.TryRemove(listener, out _);
        listener.Events.Writer.TryComplete();
    }

    /// <summary>Tells the tabs of whoever the notice is for that their bell has something new.</summary>
    public void Notify(ulong guildId, ulong audience)
    {
        foreach (var listener in listeners.Keys)
            if (listener.GuildId == guildId && (audience == NoticeAudience.Everyone || (audience == NoticeAudience.Admins && listener.Admin)
                || listener.UserId == audience))
                listener.Events.Writer.TryWrite("notify");
    }

    /// <summary>
    /// Asks every tab in the server to load the parts of its page marked with <paramref name="topic"/> again. With
    /// <paramref name="atMostEvery"/>, repeats inside that time become one refresh at its end, so changes can come in
    /// bursts and the last one is still shown.
    /// </summary>
    public void Refresh(ulong guildId, string topic, TimeSpan atMostEvery = default)
    {
        if (atMostEvery > TimeSpan.Zero)
        {
            var key = (guildId, topic);
            lock (recent)
            {
                var now = time.GetUtcNow();
                if (recent.TryGetValue(key, out var sent))
                {
                    if (sent.Later is not null)
                        return;
                    var left = sent.Last + atMostEvery - now;
                    if (left > TimeSpan.Zero)
                    {
                        recent[key] = (sent.Last, time.CreateTimer(_ => SendLate(key), null, left, Timeout.InfiniteTimeSpan));
                        return;
                    }
                }
                recent[key] = (now, null);
            }
        }
        Send(guildId, topic);
    }

    /// <summary>The same for every server with an open tab, for changes that belong to a person and not to a server.</summary>
    public void RefreshEverywhere(string topic, TimeSpan atMostEvery = default)
    {
        foreach (ulong guildId in listeners.Keys.Select(listener => listener.GuildId).Distinct())
            Refresh(guildId, topic, atMostEvery);
    }

    private void SendLate((ulong Guild, string Topic) key)
    {
        lock (recent)
        {
            if (recent.TryGetValue(key, out var sent))
                sent.Later?.Dispose();
            recent[key] = (time.GetUtcNow(), null);
        }
        Send(key.Guild, key.Topic);
    }

    private void Send(ulong guildId, string topic)
    {
        foreach (var listener in listeners.Keys)
            if (listener.GuildId == guildId)
                listener.Events.Writer.TryWrite("refresh:" + topic);
    }
}

/// <summary>Adds a notice to the dashboard's bell and tells open tabs and phones about it. Best effort: a failure is logged, never thrown.</summary>
public sealed partial class DashboardNotices(IDashboardNoticeStore store, LiveHub hub, IPhonePushes phones, TimeProvider clock, ILogger<DashboardNotices> logger)
{
    public Task AddAsync(ulong guildId, ulong audience, string kind, IReadOnlyList<string> args, string? url, string? key = null,
        CancellationToken cancellationToken = default) => AddAsync(guildId, audience, kind, args, url, key, true, null, null, cancellationToken);

    /// <param name="push">False for what the person doesn't want to be told about: it is only in the bell.</param>
    /// <param name="except">Whoever did it; their phones stay silent.</param>
    /// <param name="told">Who gets a Discord message about it; their phones stay silent unless they want both.</param>
    public async Task AddAsync(ulong guildId, ulong audience, string kind, IReadOnlyList<string> args, string? url, string? key, bool push, IReadOnlyCollection<ulong>? except,
        IReadOnlyCollection<ulong>? told, CancellationToken cancellationToken)
    {
        try
        {
            if (await store.AddAsync(guildId, audience, kind, args, url, clock.GetUtcNow(), key, cancellationToken) == 0)
                return;
            hub.Notify(guildId, audience);
            if (push)
                phones.Send(new PhonePush(guildId, audience, kind, args, url, except, told));
        }
        catch (Exception error) when (error is InvalidOperationException or Microsoft.Data.Sqlite.SqliteException or OperationCanceledException)
        {
            LogFailed(logger, kind, guildId, error.Message);
        }
    }

    /// <summary>The same notice for several members.</summary>
    public Task AddAsync(ulong guildId, IEnumerable<ulong> members, string kind, IReadOnlyList<string> args, string? url,
        CancellationToken cancellationToken = default) => AddAsync(guildId, members, kind, args, url, null, cancellationToken);

    public async Task AddAsync(ulong guildId, IEnumerable<ulong> members, string kind, IReadOnlyList<string> args, string? url,
        IReadOnlyCollection<ulong>? told, CancellationToken cancellationToken)
    {
        foreach (ulong member in members.Distinct())
            await AddAsync(guildId, member, kind, args, url, null, true, null, told, cancellationToken);
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Couldn't add the {Kind} notice in server {GuildId}: {Reason}")]
    private static partial void LogFailed(ILogger logger, string kind, ulong guildId, string reason);
}
