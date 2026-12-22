namespace HappyMix.Application.Abstractions.Settings;

/// <summary>
/// Settings of the whole bot, by their configuration path ("Logs:RetentionDays"). What the bot's owner saves on the
/// dashboard is kept in the database and wins over the configuration files; the running bot sees it at once.
/// </summary>
public interface IBotConfiguration
{
    /// <summary>The value in use, or null when it isn't set anywhere.</summary>
    string? Read(string path);

    /// <summary>The value without what was saved on the dashboard.</summary>
    string? ReadUsual(string path);

    /// <summary>Saves values by path; null goes back to the usual value.</summary>
    Task SaveAsync(IReadOnlyDictionary<string, string?> changes, CancellationToken cancellationToken = default);
}
