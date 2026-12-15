namespace HappyMix.Application.Abstractions.Players;

/// <summary>
/// One of a Discord account's Riot accounts, found by its Riot ID (<c>name#tag</c>) on one League of Legends server
/// (<see cref="Region"/>, a platform code such as <c>euw1</c>). <see cref="Puuid"/> is Riot's id for the account, which
/// stays the same when the person renames it. Like Steam, a person can link several accounts; the first is the main one.
/// </summary>
public sealed record RiotAccount(ulong UserId, string Puuid, string GameName, string TagLine, string Region, DateTimeOffset LinkedAt)
{
    public bool IsMain { get; init; } = true;
    /// <summary>Whether this account's League of Legends stats are shown to the person's groups while they share stats.</summary>
    public bool ShowStats { get; init; } = true;
    public string? Label { get; init; }

    public string RiotId => $"{GameName}#{TagLine}";
}

/// <summary>Riot account links in the RiotAccounts table. Data belongs to the Discord account, not to a server.</summary>
public interface IRiotAccountStore
{
    /// <summary>The person's accounts, main first, then in the order they were linked.</summary>
    Task<IReadOnlyList<RiotAccount>> ListAsync(ulong userId);
    Task<RiotAccount?> FindOwnerAsync(string puuid);
    Task SaveAsync(RiotAccount account);
    /// <summary>Removes one account; when it was the main one, the oldest remaining account becomes main.</summary>
    Task RemoveAsync(ulong userId, string puuid);
    Task SetMainAsync(ulong userId, string puuid);

    /// <summary>The saved ARAM checks of these players, by puuid.</summary>
    Task<IReadOnlyDictionary<string, HappyMix.Application.Abstractions.Stats.LolAramCheck>> ListAramAsync(IReadOnlyCollection<string> puuids);

    Task SaveAramAsync(HappyMix.Application.Abstractions.Stats.LolAramCheck check);

    /// <summary>How many players were checked for ARAM since then (the Riot call budget).</summary>
    Task<int> CountAramChecksAsync(DateTimeOffset since);
}
