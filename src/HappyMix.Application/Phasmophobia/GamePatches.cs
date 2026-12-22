namespace HappyMix.Application.Phasmophobia;

/// <summary>The newest Phasmophobia patch announced on Steam: its title, version (when the title has one), date and link.</summary>
public sealed record GamePatch(string Title, string? Version, DateTimeOffset Date, string Url);

public interface IGamePatches
{
    /// <summary>The newest patch, or null when Steam doesn't answer.</summary>
    Task<GamePatch?> LatestAsync(CancellationToken ct = default);
}

/// <summary>Whether a set of built-in data needs a look: a patch came out after the check, or the checked version is unknown.</summary>
public sealed record DataCheckStatus(GameDataCheck Check, bool NeedsCheck)
{
    public static DataCheckStatus For(GameDataCheck check, GamePatch? patch) =>
        new(check, check.GameVersion is null
            || (patch is not null && DateOnly.FromDateTime(patch.Date.UtcDateTime) >= check.CheckedOn && patch.Version != check.GameVersion));
}
