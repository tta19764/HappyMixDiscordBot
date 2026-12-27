namespace HappyMix.Application.Abstractions.Utility;

/// <summary>What adding a video did.</summary>
public enum AddOutcome { Added, Duplicate, Dead, NotAVideo, MissingDetails }

/// <summary>What a channel scan found.</summary>
public sealed record UtilityScanReport(int Channels, int Messages, int Links, int Added, int Dead, int Known, int Unknown, bool Running,
    DateTimeOffset StartedAt, string? Error = null);

/// <summary>Adds lineup videos, after checking their links, and finds them in a server's map channels.</summary>
public interface IUtilityLibrary
{
    /// <summary>
    /// Adds one video with its lineup, or the lineup to the video when it is here already; new position names are
    /// remembered for the map.
    /// </summary>
    Task<(AddOutcome Outcome, UtilityClip? Clip)> AddAsync(ulong guildId, ulong userId, string url, string map, UtilitySide? side, UtilityKind? kind,
        string? landing, string? throwFrom, int? startsAt, CancellationToken ct);

    /// <summary>Adds another lineup to the video of <paramref name="clip"/>.</summary>
    Task<AddOutcome> AddToAsync(UtilityClip clip, ulong userId, string map, UtilitySide? side, UtilityKind? kind, string? landing, string? throwFrom, int? startsAt, CancellationToken ct);

    /// <summary>Sets a lineup's details (or an unsorted video's first ones) and remembers new position names; false when the server doesn't have it.</summary>
    Task<bool> UpdateAsync(ulong guildId, ulong userId, Guid id, string map, UtilitySide? side, UtilityKind? kind, string? landing, string? throwFrom, int? startsAt, CancellationToken ct);

    /// <summary>The server's map channels: which map each channel is for.</summary>
    Task<IReadOnlyDictionary<ulong, string>> ChannelsAsync(ulong guildId, CancellationToken ct);

    Task SetChannelsAsync(ulong guildId, IReadOnlyCollection<UtilityChannel> channels, CancellationToken ct);

    /// <summary>The last or running reading of the map channels, if any since the bot started.</summary>
    UtilityScanReport? ScanFor(ulong guildId);

    /// <summary>Starts reading the map channels; false when none are set or they are being read already.</summary>
    Task<bool> StartScanAsync(ulong guildId, ulong userId, CancellationToken ct);
}
