namespace HappyMix.Application.Settings;

/// <summary>A job the bot repeats, and how far its owner may change how often. Jobs that ask other sites never run more often than usual.</summary>
/// <param name="Every">Minutes between runs.</param>
public sealed record BotJob(string Name, int Every, int Min, int Max)
{
    /// <summary>Where the owner's own interval is saved.</summary>
    public string Path => $"Jobs:{Name}:Minutes";
}

/// <summary>Every job the bot repeats.</summary>
public static class BotJobs
{
    public static readonly IReadOnlyList<BotJob> All =
    [
        new("synchronize-esports-matches", 1, 1, 15),
        new("dispatch-event-messages", 1, 1, 10),
        new("publish-event-channels", 1, 1, 5),
        new("publish-polls", 1, 1, 10),
        new("release-held-messages", 1, 1, 15),
        new("remind-streaks", 1, 1, 10),
        new("send-birthday-alerts", 15, 5, 60),
        new("sync-steam-playing", 2, 2, 5),
        new("sweep-playing", 5, 1, 15),
        new("refresh-game-stats", 10, 10, 120),
        new("refresh-matches", 10, 10, 120),
        new("read-faceit-matches", 10, 10, 120),
        new("steam-inventory", 10, 10, 120),
        new("check-parcels", 30, 30, 360),
        new("coins", 5, 1, 30),
        new("award-weekly-titles", 20, 5, 30),
        new("post-weekly-digests", 60, 15, 180),
        new("post-esports-weeks", 60, 30, 180),
        new("post-dota-meta", 60, 30, 180),
        new("publish-game-news", 10, 10, 180),
        new("read-battlegrounds", 60, 30, 360),
        new("watch-releases", 30, 30, 360),
        new("refresh-anime", 1440, 720, 2880),
        new("renew-release-dates", 180, 180, 1440),
        new("check-clips", 60, 30, 360),
        new("voice-habits", 360, 60, 1440),
        new("publish-release-notes", 1, 1, 60)
    ];

    public static BotJob? Find(string name) => All.FirstOrDefault(job => job.Name == name);
}
