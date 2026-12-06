namespace HappyMix.Domain.Esports;

/// <summary>A CS2 map or Dota 2 game within a series.</summary>
/// <param name="Id">Provider game ID scoped to its discipline.</param>
/// <param name="Position">One-based position within the series.</param>
/// <param name="Status">Provider lifecycle status.</param>
/// <param name="Complete">Whether a final game result is available.</param>
/// <param name="WinnerId">Winning team, if known.</param>
public sealed record EsportsGame(
    long Id,
    int Position,
    string Status,
    bool Complete,
    long? WinnerId)
{
    /// <summary>PandaScore can report a finished game and winner before setting its completion flag.</summary>
    public bool HasResult => Complete ||
        (WinnerId is > 0 && string.Equals(Status, "finished", StringComparison.OrdinalIgnoreCase));

    /// <summary>CS2: the map's name, like "Mirage", when the provider gives game details.</summary>
    public string? Map { get; init; }

    /// <summary>CS2: rounds won by each team on this map, when the provider gives game details.</summary>
    public IReadOnlyList<EsportsTeamResult> Rounds { get; init; } = [];

    /// <summary>How long the map or game lasted, in seconds, once finished.</summary>
    public int? LengthSeconds { get; init; }
}
