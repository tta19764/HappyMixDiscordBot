namespace HappyMix.Application.Abstractions.Dashboard;

/// <summary>Small per-member dashboard choices in a server, like the Home layout and pinned pages.</summary>
public interface IDashboardPreferenceStore
{
    /// <summary>Stands in for a member in values that apply to the whole server.</summary>
    const ulong ServerDefault = 0;

    Task<string?> GetAsync(ulong guildId, ulong userId, string key, CancellationToken cancellationToken = default);

    /// <summary>The value of everyone who has one, by member.</summary>
    Task<IReadOnlyDictionary<ulong, string>> ListAsync(ulong guildId, string key, CancellationToken cancellationToken = default);

    /// <summary>Saves the value, or removes it when null.</summary>
    Task SaveAsync(ulong guildId, ulong userId, string key, string? value, CancellationToken cancellationToken = default);
}
