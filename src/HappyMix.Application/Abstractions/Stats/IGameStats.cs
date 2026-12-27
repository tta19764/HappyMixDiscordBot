namespace HappyMix.Application.Abstractions.Stats;

/// <summary>
/// Games with stats cards. A group gets a card game when its games include that Steam app (or, for League of Legends,
/// that IGDB game). Dota 2 and CS2 cards are per Steam account; League of Legends cards are per Riot account.
/// </summary>
public enum StatsGame { Dota2, Cs2, Lol }

/// <summary>Why a card has no numbers: shown to the owner as a fix, to others as a plain state.</summary>
public enum StatsStatus
{
    Ok,
    /// <summary>The account has no public match data (Dota 2: "Expose Public Match Data" is off).</summary>
    NoPublicData,
    /// <summary>No account on the stats service (CS2: no FACEIT account for this Steam account).</summary>
    NoAccount,
    /// <summary>The stats service didn't answer; the last good data, if any, is kept.</summary>
    Error
}

public sealed record DotaHero(int Id, string Name, string? Image, int Games, int Wins);

/// <param name="RankTier">Dota's medal as two digits: tens are the medal (1 Herald … 8 Immortal), ones the stars.</param>
/// <param name="Wins">Wins over the last 30 days.</param>
/// <param name="TopHeroes">Most played heroes over the last 90 days.</param>
public sealed record DotaProfile(long AccountId, string? Persona, int? RankTier, int? LeaderboardRank, int Wins, int Losses,
    IReadOnlyList<DotaHero> TopHeroes)
{
    /// <summary>The last (up to) 20 matches: form, averages, solo vs party and ranked results.</summary>
    public DotaRecent? Recent { get; init; }
    /// <summary>Games per role, most played first: positions 1–5 from STRATZ, or lanes from OpenDota.</summary>
    public IReadOnlyList<DotaRole> Roles { get; init; } = [];
    /// <summary>"STRATZ" (positions over the last 50 matches) or "OpenDota" (lanes over the last 20).</summary>
    public string? RolesFrom { get; init; }
    /// <summary>People played with on the same team (OpenDota peers), most games first.</summary>
    public IReadOnlyList<DotaPeer> Peers { get; init; } = [];
    /// <summary>The medal once a day, kept by the bot: OpenDota only knows the current one. Oldest first.</summary>
    public IReadOnlyList<DotaRankPoint> RankHistory { get; init; } = [];
    /// <summary>The last (up to) 20 matches of every kind, newest first, to list and filter on the card.</summary>
    public IReadOnlyList<DotaGame> Games { get; init; } = [];
}

/// <summary>One of the last matches on a Dota 2 card.</summary>
/// <param name="Kind">"ranked" (ranked matchmaking), "normal" (unranked matchmaking), "turbo", or "other" (custom lobbies, events, other modes).</param>
/// <param name="Mode">The game mode as a lower-case code like all_pick, when known.</param>
/// <param name="Party">Played in a party (with others queued together).</param>
public sealed record DotaGame(long MatchId, DateTimeOffset StartedAt, int DurationSeconds, bool Won, string? Hero, string? Image,
    int Kills, int Deaths, int Assists, int Gpm, int Xpm, string Kind, string? Mode, bool Party);

/// <param name="Form">Newest first: W for a win, L for a loss.</param>
/// <param name="Streak">Positive: wins in a row; negative: losses in a row.</param>
/// <param name="RankedGames">Ranked matchmaking games among them (the ones that move MMR).</param>
public sealed record DotaRecent(int Matches, int Wins, string Form, int Streak, double Kills, double Deaths, double Assists, int Gpm, int Xpm,
    int SoloGames, int SoloWins, int PartyGames, int PartyWins, int RankedGames, int RankedWins);

/// <param name="Key">"1"–"5" for positions (STRATZ), or "safe", "mid", "off", "jungle", "roam" for lanes (OpenDota).</param>
public sealed record DotaRole(string Key, int Games, int Wins);

/// <param name="AccountId">Dota's 32-bit account id.</param>
/// <param name="Games">Games on the same team.</param>
public sealed record DotaPeer(long AccountId, int Games, int Wins);

public sealed record DotaRankPoint(DateOnly Day, int RankTier);

public sealed record Cs2Map(string Name, int Matches, double? WinRate)
{
    public int? Wins { get; init; }
    public double? KillDeath { get; init; }
    public double? Headshots { get; init; }
}

/// <param name="Level">FACEIT skill level, 1–10.</param>
public sealed record Cs2Profile(string FaceitId, string Nickname, int? Level, int? Elo, int Matches, double? WinRate, double? KillDeath,
    double? Headshots, IReadOnlyList<Cs2Map> Maps)
{
    public int? Wins { get; init; }
    public int? LongestStreak { get; init; }
    public int? CurrentStreak { get; init; }
    /// <summary>The last FACEIT results, newest first: "W" or "L".</summary>
    public string? Recent { get; init; }
    /// <summary>Average damage per round.</summary>
    public double? Adr { get; init; }
    /// <summary>Two-letter country code from FACEIT.</summary>
    public string? Country { get; init; }
    public string? Region { get; init; }
    public string? Avatar { get; init; }
    /// <summary>
    /// One Elo per day, oldest first, built up by the bot's own refreshes (FACEIT only knows today's).
    /// Kept for <see cref="HappyMix.Application.Stats.Faceit.HistoryDays"/>.
    /// </summary>
    public IReadOnlyList<EloPoint> EloHistory { get; init; } = [];
}

public sealed record EloPoint(DateOnly Day, int Elo);

/// <summary>One map of a FACEIT match as one account played it, kept for the seasons.</summary>
/// <param name="Round">1, or which map of a longer match.</param>
/// <param name="Adr">Damage per round; FACEIT has it only since June 2024.</param>
public sealed record FaceitMatch(ulong UserId, string SteamId, string MatchId, int Round, DateTimeOffset FinishedAt, bool Won, string? Map, int Kills, int Deaths, int Assists,
    double? KillDeath, double? Adr, double? Headshots, int? Rounds, int? OurScore, int? TheirScore);

/// <summary>A part of someone's FACEIT matches, newest first.</summary>
/// <param name="Full">There may be older ones.</param>
/// <param name="NewestAt">Also counts matches that aren't kept, like 2v2.</param>
public sealed record FaceitMatchPage(IReadOnlyList<FaceitMatch> Matches, bool Full, DateTimeOffset? NewestAt, DateTimeOffset? OldestAt);

/// <summary>How far one account's FACEIT matches were read. Nothing is missing between the newest and the oldest.</summary>
/// <param name="Total">FACEIT's own count when it was read last.</param>
/// <param name="Whole">There is nothing older to read.</param>
public sealed record FaceitReading(ulong UserId, string SteamId, string FaceitId, DateTimeOffset CheckedAt, int Total, DateTimeOffset? NewestAt, DateTimeOffset? OldestAt, bool Whole);

/// <summary>A FACEIT match with its two teams, also before it starts.</summary>
/// <param name="Status">FACEIT's own word, like VOTING, READY, ONGOING or FINISHED.</param>
/// <param name="Map">The chosen map; null while it isn't.</param>
/// <param name="Pool">The maps of the vote; empty when FACEIT doesn't say.</param>
public sealed record FaceitRoom(string MatchId, string Status, string? Map, IReadOnlyList<string> Pool, IReadOnlyList<FaceitSide> Sides);

public sealed record FaceitSide(string Name, IReadOnlyList<FaceitRosterPlayer> Players);

public sealed record FaceitRosterPlayer(string FaceitId, string Nickname, int? Level);

/// <summary>
/// A fetched card for one person and game. <see cref="Payload"/> is the profile as JSON when there is one;
/// <see cref="Reason"/> says why the last lookup didn't give a card (also written to the logs).
/// </summary>
public sealed record CachedStats(ulong UserId, StatsGame Game, StatsStatus Status, string? Payload, DateTimeOffset FetchedAt, string? Reason = null)
{
    /// <summary>The account the card is for: a SteamID64 (Dota 2, CS2) or a Riot puuid (League of Legends).</summary>
    public string? SteamId { get; init; }

    /// <summary>
    /// When the shown numbers were last read successfully. A failed lookup keeps the earlier numbers and this time, so
    /// a card never claims to be fresher than its data. Null when no lookup has worked yet.
    /// </summary>
    public DateTimeOffset? SucceededAt { get; init; }

    /// <summary>The time to show as "updated": the last successful lookup, or the last try when none worked.</summary>
    public DateTimeOffset ShownAt => SucceededAt ?? FetchedAt;
}

/// <param name="Reason">Why there's no profile: the service's answer, a missing setting, or what the player can fix.</param>
public sealed record StatsFetch<T>(StatsStatus Status, T? Profile, string? Reason = null) where T : class;

/// <summary>
/// One person's line in a match: the result from their side, their hero (Dota 2) or the map (CS2) and their numbers.
/// <see cref="MatchId"/> is the service's id (OpenDota match id, FACEIT match id), the same for everyone in the match.
/// </summary>
/// <param name="Pick">Dota 2: the hero's name. CS2: the map, like de_mirage.</param>
/// <param name="Image">Dota 2: the hero picture.</param>
/// <param name="Score">CS2: the final score from this player's side, like "13 / 9".</param>
public sealed record PlayerMatch(ulong UserId, StatsGame Game, string MatchId, DateTimeOffset StartedAt, int DurationSeconds, bool Won,
    string? Pick, string? Image, int Kills, int Deaths, int Assists, double? Headshots = null, string? Score = null, string? Kind = null);

/// <summary>A match two or more members of a group played together.</summary>
public sealed record GroupRecap(Guid GroupId, StatsGame Game, string MatchId, DateTimeOffset StartedAt, int DurationSeconds,
    IReadOnlyList<PlayerMatch> Players)
{
    /// <summary>Won, lost, or null when the members played on opposite sides.</summary>
    public bool? Won => Players.All(player => player.Won) ? true : Players.All(player => !player.Won) ? false : null;

    /// <summary>Everyone in the match, both teams, once it was read; null until then.</summary>
    public MatchDetail? Detail { get; init; }
}

/// <summary>
/// A whole match: both sides with their score and every player. Side 0 is Radiant (Dota 2) or the first FACEIT team.
/// </summary>
/// <param name="Mode">Dota 2: the game mode as a lower-case code like all_pick or turbo. CS2: null.</param>
/// <param name="Map">CS2: the map, like de_mirage.</param>
public sealed record MatchDetail(StatsGame Game, string MatchId, int? WinningSide, IReadOnlyList<MatchSide> Sides,
    IReadOnlyList<MatchParticipant> Players, string? Mode = null, bool Ranked = false, string? Map = null);

/// <param name="Name">Radiant, Dire, or the FACEIT team name.</param>
/// <param name="Score">Dota 2: kills. CS2: rounds won.</param>
public sealed record MatchSide(int Side, string Name, int? Score);

/// <summary>
/// One player of a match. <see cref="Name"/> is null for players who keep their match data private.
/// <see cref="AccountId"/> is the Dota 2 account id (32-bit) or the FACEIT player id.
/// </summary>
/// <param name="Pick">Dota 2: the hero.</param>
public sealed record MatchParticipant(int Side, string? AccountId, string? Name, string? Pick, string? Image, int Kills, int Deaths, int Assists)
{
    public int? Level { get; init; }
    public int? NetWorth { get; init; }
    public int? GoldPerMinute { get; init; }
    public int? XpPerMinute { get; init; }
    public int? LastHits { get; init; }
    public int? Denies { get; init; }
    public int? HeroDamage { get; init; }
    public int? TowerDamage { get; init; }
    public int? Healing { get; init; }
    /// <summary>Dota 2: position 1–5 when the service knows it.</summary>
    public int? Position { get; init; }
    /// <summary>CS2: headshot percentage, average damage per round and MVP stars.</summary>
    public double? Headshots { get; init; }
    public double? Adr { get; init; }
    public int? Mvps { get; init; }
}

/// <summary>Stats sharing choices and the card cache.</summary>
public interface IGameStatsStore
{
    Task<IReadOnlySet<ulong>> ListSharingAsync(IReadOnlyCollection<ulong> userIds);
    Task<IReadOnlyList<ulong>> ListAllSharingAsync();
    Task SetSharingAsync(ulong userId, bool share, DateTimeOffset at);
    Task<IReadOnlyList<CachedStats>> ListCachedAsync(IReadOnlyCollection<ulong> userIds);
    Task SaveCachedAsync(CachedStats stats);
    Task RemoveCachedAsync(ulong userId);
    /// <summary>Removes the cards and FACEIT matches of one Steam account, when it is hidden or unlinked.</summary>
    Task RemoveCachedAsync(ulong userId, string steamId);

    /// <summary>Adds matches; a match already saved for that person and game is left as it is.</summary>
    Task SaveMatchesAsync(IReadOnlyCollection<PlayerMatch> matches);
    Task<IReadOnlyList<PlayerMatch>> ListMatchesAsync(IReadOnlyCollection<ulong> userIds, DateTimeOffset since);
    Task<DateTimeOffset?> MatchesFetchedAtAsync(ulong userId, StatsGame game);
    Task SetMatchesFetchedAtAsync(ulong userId, StatsGame game, DateTimeOffset at);
    Task RemoveMatchesAsync(ulong userId);
    /// <summary>Removes matches (and their details) that started before <paramref name="before"/>.</summary>
    Task PruneMatchesAsync(DateTimeOffset before);

    /// <summary>Saves FACEIT matches for the seasons. Accounts without a saved card, like ones hidden meanwhile, are left out.</summary>
    Task SaveFaceitMatchesAsync(IReadOnlyCollection<FaceitMatch> matches);
    Task<IReadOnlyList<FaceitMatch>> ListFaceitMatchesAsync(IReadOnlyCollection<ulong> userIds, DateTimeOffset from, DateTimeOffset until);
    /// <summary>How many matches these people have in each span, in the same order.</summary>
    Task<IReadOnlyList<int>> CountFaceitMatchesAsync(IReadOnlyCollection<ulong> userIds, IReadOnlyList<(DateTimeOffset From, DateTimeOffset Until)> spans);
    Task<IReadOnlyList<FaceitReading>> ListFaceitReadingsAsync(IReadOnlyCollection<ulong> userIds);
    Task SaveFaceitReadingAsync(FaceitReading reading);
    Task RemoveFaceitMatchesAsync(ulong userId, string steamId);

    /// <summary>Saved details of matches, by game and match id; matches without details are left out.</summary>
    Task<IReadOnlyDictionary<(StatsGame Game, string MatchId), MatchDetail>> ListMatchDetailsAsync(IReadOnlyCollection<(StatsGame Game, string MatchId)> matches);
    Task SaveMatchDetailAsync(MatchDetail detail, DateTimeOffset startedAt, DateTimeOffset at);

    /// <summary>Records that a group's recap of a match was handled; false when it already was.</summary>
    Task<bool> MarkRecapAsync(ulong guildId, Guid groupId, StatsGame game, string matchId, DateTimeOffset at);
    Task<bool> GetRecapChannelAsync(ulong guildId, Guid groupId);
    Task SetRecapChannelAsync(ulong guildId, Guid groupId, bool post);

    Task<bool> GetDigestChannelAsync(ulong guildId, Guid groupId);
    Task SetDigestChannelAsync(ulong guildId, Guid groupId, bool post);
    /// <summary>Claims a group's digest for the week starting <paramref name="weekStart"/>; false when already claimed.</summary>
    Task<bool> MarkDigestAsync(ulong guildId, Guid groupId, DateOnly weekStart);
}

/// <summary>Posts a group's match recap in its notification channel. Best effort.</summary>
public interface IRecapPublisher
{
    Task PublishAsync(ulong guildId, string groupName, GroupRecap recap, CancellationToken cancellationToken);

    /// <summary>Posts last week's summary (<paramref name="weekStart"/> is that week's Monday) in the group's channel.</summary>
    Task PublishDigestAsync(ulong guildId, Guid groupId, string groupName, DateOnly weekStart,
        IReadOnlyList<HappyMix.Application.Stats.GroupDigest> digests, CancellationToken cancellationToken);
}

/// <summary>Public stats services: OpenDota for Dota 2 and FACEIT for CS2.</summary>
public interface IGameStatsDirectory
{
    /// <summary>Whether CS2 cards can be fetched (a FACEIT key is configured).</summary>
    bool Cs2Enabled { get; }

    /// <summary>
    /// Whether the bot's own scheduled refreshes may still call the services today. Without an OpenDota key its free
    /// daily limit is shared with Refresh clicks, so scheduled refreshes stop at a budget and leave the rest for people.
    /// </summary>
    bool BackgroundBudgetLeft => true;

    Task<StatsFetch<DotaProfile>> GetDotaAsync(string steamId64, CancellationToken cancellationToken);
    Task<StatsFetch<Cs2Profile>> GetCs2Async(string steamId64, CancellationToken cancellationToken);

    /// <summary>The person's last matches (OpenDota: up to 20; FACEIT: up to 10, with their stats per match).</summary>
    /// <param name="known">Match ids already saved, so the service isn't asked for their details again.</param>
    Task<StatsFetch<IReadOnlyList<PlayerMatch>>> GetMatchesAsync(ulong userId, StatsGame game, string steamId64,
        IReadOnlySet<string> known, CancellationToken cancellationToken);

    /// <summary>Every player of one match (STRATZ or OpenDota for Dota 2, FACEIT for CS2). One call per match.</summary>
    Task<StatsFetch<MatchDetail>> GetMatchDetailAsync(StatsGame game, string matchId, CancellationToken cancellationToken) =>
        Task.FromResult(new StatsFetch<MatchDetail>(StatsStatus.NoAccount, null, "Match details aren't available."));

    /// <summary>A FACEIT match with its teams, also one that hasn't started.</summary>
    Task<StatsFetch<FaceitRoom>> GetFaceitRoomAsync(string matchId, CancellationToken cancellationToken) =>
        Task.FromResult(new StatsFetch<FaceitRoom>(StatsStatus.NoAccount, null, "FACEIT matches aren't available."));

    /// <summary>Up to a hundred of a FACEIT account's matches with their numbers, newest first. One call.</summary>
    /// <param name="from">Not older than this.</param>
    /// <param name="until">Not newer than this.</param>
    Task<StatsFetch<FaceitMatchPage>> GetFaceitMatchesAsync(ulong userId, string steamId64, string faceitId, DateTimeOffset? from, DateTimeOffset? until, CancellationToken cancellationToken) =>
        Task.FromResult(new StatsFetch<FaceitMatchPage>(StatsStatus.NoAccount, null, "FACEIT matches aren't available."));

    /// <summary>The CS2 card of a FACEIT player who may not be linked here. Kept for half an hour.</summary>
    Task<StatsFetch<Cs2Profile>> GetFaceitPlayerAsync(string faceitId, CancellationToken cancellationToken) =>
        Task.FromResult(new StatsFetch<Cs2Profile>(StatsStatus.NoAccount, null, "FACEIT players aren't available."));
}
