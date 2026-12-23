namespace HappyMix.Application.Abstractions.Roles;

/// <summary>A set of rights an administrator saved under a name.</summary>
public sealed record SavedPreset(Guid Id, string Name, ulong Rights);

/// <summary>What administrators decided about a server's roles, beyond what Discord keeps.</summary>
/// <param name="Shown">Roles always or never shown on profiles; the others follow HappyMix's own judgement.</param>
/// <param name="Personal">The role HappyMix made for a member's rights, by member. Members with the same rights share one.</param>
/// <param name="Dismissed">Keys of the advice an administrator doesn't want.</param>
public sealed record RoleNotes(IReadOnlyDictionary<ulong, bool> Shown, IReadOnlyDictionary<ulong, ulong> Personal, IReadOnlySet<string> Dismissed,
    IReadOnlyList<SavedPreset> Presets)
{
    private static readonly IReadOnlyDictionary<ulong, string> Nothing = new Dictionary<ulong, string>();

    /// <summary>The set a role follows: the key of a ready one or the id of a saved one.</summary>
    public IReadOnlyDictionary<ulong, string> Sets { get; init; } = Nothing;

    /// <summary>How roles look on the dashboard, where somebody chose.</summary>
    public IReadOnlyDictionary<ulong, string> Looks { get; init; } = Nothing;

    /// <summary>Roles HappyMix made in place of another one with some rights taken out, with that other one.</summary>
    public IReadOnlyDictionary<ulong, ulong> Copies { get; init; } = new Dictionary<ulong, ulong>();
}

public interface IRoleStore
{
    Task<RoleNotes> GetAsync(ulong guildId, CancellationToken cancellationToken = default);

    /// <param name="shown">Null to let HappyMix decide again.</param>
    Task SetShownAsync(ulong guildId, ulong roleId, bool? shown, CancellationToken cancellationToken = default);

    /// <param name="key">Null when the role follows none any more.</param>
    Task SetFollowedAsync(ulong guildId, ulong roleId, string? key, CancellationToken cancellationToken = default);

    /// <param name="look">Null for the usual one.</param>
    Task SetLookAsync(ulong guildId, ulong roleId, string? look, CancellationToken cancellationToken = default);

    Task SetCopyAsync(ulong guildId, ulong roleId, ulong original, CancellationToken cancellationToken = default);

    /// <param name="roleId">Null when the member's own role is gone.</param>
    Task SetPersonalAsync(ulong guildId, ulong userId, ulong? roleId, CancellationToken cancellationToken = default);

    /// <summary>Forgets everything about a deleted role.</summary>
    Task ForgetAsync(ulong guildId, ulong roleId, CancellationToken cancellationToken = default);

    Task SetDismissedAsync(ulong guildId, string advice, bool dismissed, CancellationToken cancellationToken = default);

    Task SavePresetAsync(ulong guildId, SavedPreset preset, CancellationToken cancellationToken = default);

    Task RemovePresetAsync(ulong guildId, Guid id, CancellationToken cancellationToken = default);
}
