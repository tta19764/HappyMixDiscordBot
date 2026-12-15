using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Stats;

namespace HappyMix.Application.Stats;

/// <summary>A League of Legends server: its platform code, its short name and the Riot API cluster its matches are on.</summary>
public sealed record LolRegion(string Code, string Name, string Cluster, string AccountCluster);

/// <summary>Averages over the last matches (remakes left out).</summary>
/// <param name="Form">Newest first: W for a win, L for a loss.</param>
/// <param name="Streak">Positive: wins in a row; negative: losses in a row.</param>
public sealed record LolRecent(int Matches, int Wins, string Form, int Streak, double Kills, double Deaths, double Assists, double CsPerMinute,
    double VisionPerMinute, int DamagePerMinute)
{
    /// <summary>(Kills + assists) / deaths, with no deaths counted as one.</summary>
    public double Kda => (Kills + Assists) / Math.Max(1, Deaths);
}

/// <summary>A champion's games among the last matches.</summary>
public sealed record LolChampionGames(string Champion, string ChampionKey, int Games, int Wins, double Kda);

/// <summary>A match two or more members played together, with each member's line.</summary>
public sealed record LolTogether(string MatchId, DateTimeOffset StartedAt, int DurationSeconds, int QueueId, IReadOnlyList<(ulong UserId, LolMatch Match)> Players)
{
    /// <summary>Won, lost, or null when the members played on opposite teams.</summary>
    public bool? Won => Players.All(player => player.Match.Won) ? true : Players.All(player => !player.Match.Won) ? false : null;
}

/// <summary>One member's League of Legends card for one Riot account.</summary>
public sealed record LolCard(ulong UserId, bool Shares, RiotAccount? Account, CachedStats? Stats)
{
    public LolProfile? Profile => GameStats.Read<LolProfile>(Stats);
}

public static class LolStats
{
    /// <summary>League of Legends on IGDB, which is how groups and game lists add it (it isn't on Steam).</summary>
    public const string IgdbId = "115";
    public const string Name = "League of Legends";
    public const int MaxAccounts = 5;
    /// <summary>Matches read per refresh; older ones the card already has are kept up to <see cref="KeptMatches"/>.</summary>
    public const int MatchesPerFetch = 10;
    public const int KeptMatches = 20;
    /// <summary>Games shorter than this are remakes: they don't count for form or averages.</summary>
    public const int RemakeSeconds = 300;

    public static readonly IReadOnlyList<LolRegion> Regions =
    [
        new("euw1", "EUW", "europe", "europe"), new("eun1", "EUNE", "europe", "europe"), new("tr1", "TR", "europe", "europe"),
        new("ru", "RU", "europe", "europe"), new("me1", "ME", "europe", "europe"), new("na1", "NA", "americas", "americas"),
        new("br1", "BR", "americas", "americas"), new("la1", "LAN", "americas", "americas"), new("la2", "LAS", "americas", "americas"),
        new("kr", "KR", "asia", "asia"), new("jp1", "JP", "asia", "asia"), new("oc1", "OCE", "sea", "asia"), new("sg2", "SG", "sea", "asia"),
        new("tw2", "TW", "sea", "asia"), new("vn2", "VN", "sea", "asia")
    ];

    public static LolRegion? Region(string? code) =>
        Regions.FirstOrDefault(region => string.Equals(region.Code, code, StringComparison.OrdinalIgnoreCase)
            || string.Equals(region.Name, code, StringComparison.OrdinalIgnoreCase));

    private static readonly string[] Tiers = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
    private static readonly string[] Divisions = ["IV", "III", "II", "I"];

    /// <summary>Whether a group or a game list entry is League of Legends.</summary>
    public static bool Is(string? provider, string? externalId, string name) =>
        provider == GroupGame.IgdbProvider && externalId == IgdbId || string.Equals(name.Trim(), Name, StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// A Riot ID from what people paste: <c>name#tag</c>, also with spaces around the #, or <c>name-tag</c> as op.gg
    /// links write it. The name is 3–16 characters, the tag 3–5 letters or digits. Null when it isn't one.
    /// </summary>
    public static (string GameName, string TagLine)? ParseRiotId(string? input)
    {
        string text = (input ?? "").Trim();
        if (text.Contains('/', StringComparison.Ordinal))
            text = Uri.UnescapeDataString(text.TrimEnd('/')[(text.TrimEnd('/').LastIndexOf('/') + 1)..]);
        int split = text.LastIndexOf('#');
        if (split < 0)
            split = text.LastIndexOf('-');
        if (split <= 0)
            return null;
        string name = text[..split].Trim(), tag = text[(split + 1)..].Trim();
        if (name.Length is < 3 or > 16 || tag.Length is < 3 or > 5 || !tag.All(char.IsLetterOrDigit))
            return null;
        return (name, tag);
    }

    /// <summary>Solo/Duo first, then Flex.</summary>
    public static LolRank? Solo(LolProfile profile) => profile.Ranks.FirstOrDefault(rank => rank.Queue == "RANKED_SOLO_5x5");
    public static LolRank? Flex(LolProfile profile) => profile.Ranks.FirstOrDefault(rank => rank.Queue == "RANKED_FLEX_SR");

    /// <summary>A number that orders ranks: 400 per tier, 100 per division, then LP. -1 when unranked.</summary>
    public static int Score(LolRank? rank)
    {
        if (rank is null)
            return -1;
        int tier = Array.IndexOf(Tiers, rank.Tier.ToUpperInvariant());
        if (tier < 0)
            return -1;
        int division = rank.Division is null ? 3 : Math.Max(0, Array.IndexOf(Divisions, rank.Division.ToUpperInvariant()));
        return tier * 400 + (tier >= 7 ? 0 : division * 100) + rank.Points;
    }

    /// <summary>The tier as a lower-case word for its colour and picture, like gold; "unranked" when there's none.</summary>
    public static string TierKey(LolRank? rank) => rank is null ? "unranked" : rank.Tier.ToLowerInvariant();

    public static bool IsRemake(LolMatch match) => match.DurationSeconds < RemakeSeconds;

    /// <summary>Riot's queue id for ARAM (Howling Abyss).</summary>
    public const int AramQueue = 450;

    /// <summary>How many of the latest matches decide the ARAM player label.</summary>
    public const int AramWindow = 10;

    /// <summary>How many of the account's latest <see cref="AramWindow"/> matches were ARAM.</summary>
    public static int AramGames(IReadOnlyList<LolMatch>? matches) =>
        (matches ?? []).OrderByDescending(match => match.StartedAt).Take(AramWindow).Count(match => match.QueueId == AramQueue);

    /// <summary>An ARAM player: at least one of the latest <see cref="AramWindow"/> matches was ARAM.</summary>
    public static bool IsAramPlayer(IReadOnlyList<LolMatch>? matches) => AramGames(matches) > 0;

    /// <summary>How long an ARAM check of another player holds before Find ARAM players asks Riot again.</summary>
    public static readonly TimeSpan AramCheckedFor = TimeSpan.FromDays(1);

    /// <summary>
    /// Players Find ARAM players may check per <see cref="AramBudgetWindow"/> across the bot: two Riot calls each, so 60 of
    /// a personal key's 100 calls per 2 minutes, leaving the rest for the cards' refresh.
    /// </summary>
    public const int AramPlayersPerWindow = 30;

    public static readonly TimeSpan AramBudgetWindow = TimeSpan.FromMinutes(2);

    /// <summary>The server a match was played on, from its id (EUW1_7001 is euw1); null when unknown.</summary>
    public static string? RegionOfMatch(string matchId) =>
        matchId.IndexOf('_', StringComparison.Ordinal) is > 0 and var underscore && Region(matchId[..underscore].ToLowerInvariant()) is { } region
            ? region.Code
            : null;

    /// <summary>Every player's puuid in these cards' matches.</summary>
    public static IReadOnlyCollection<string> MatchPlayers(IEnumerable<LolProfile?> profiles) =>
        profiles.OfType<LolProfile>().SelectMany(profile => profile.Matches).SelectMany(match => match.Players)
            .Select(player => player.Puuid).Where(puuid => puuid.Length > 0).ToHashSet(StringComparer.Ordinal);

    /// <summary>ARAM players from linked cards, with checked other players added (a linked card's own count wins).</summary>
    public static IReadOnlyDictionary<string, int> WithChecked(IReadOnlyDictionary<string, int> fromCards, IReadOnlyDictionary<string, int>? checkedPlayers)
    {
        var all = new Dictionary<string, int>(checkedPlayers ?? new Dictionary<string, int>(), StringComparer.Ordinal);
        foreach (var (puuid, games) in fromCards)
            all[puuid] = games;
        return all;
    }

    /// <summary>The ARAM players among these cards: puuid to how many of their latest matches were ARAM.</summary>
    public static IReadOnlyDictionary<string, int> AramPlayers(IEnumerable<LolProfile?> profiles) =>
        profiles.OfType<LolProfile>().DistinctBy(profile => profile.Puuid, StringComparer.Ordinal)
            .Select(profile => (profile.Puuid, Games: AramGames(profile.Matches))).Where(item => item.Games > 0)
            .ToDictionary(item => item.Puuid, item => item.Games, StringComparer.Ordinal);

    /// <summary>Kinds of queue for the filter chips: ranked, normal, aram, arena or other.</summary>
    public static string Kind(int queueId) => queueId switch
    {
        420 or 440 => "ranked",
        400 or 430 or 490 => "normal",
        450 or 100 or 720 => "aram",
        1700 or 1710 => "arena",
        _ => "other"
    };

    public static LolRecent? Recent(LolProfile profile)
    {
        var games = profile.Matches.Where(match => !IsRemake(match)).OrderByDescending(match => match.StartedAt).ToArray();
        if (games.Length == 0)
            return null;
        string form = new(games.Select(match => match.Won ? 'W' : 'L').ToArray());
        int streak = games.TakeWhile(match => match.Won == games[0].Won).Count() * (games[0].Won ? 1 : -1);
        double minutes = Math.Max(1, games.Sum(match => match.DurationSeconds) / 60.0);
        return new LolRecent(games.Length, games.Count(match => match.Won), form, streak,
            games.Average(match => match.Kills), games.Average(match => match.Deaths), games.Average(match => match.Assists),
            games.Sum(match => match.Cs) / minutes, games.Sum(match => match.Vision) / minutes, (int)Math.Round(games.Sum(match => match.Damage) / minutes));
    }

    /// <summary>The most played champions among the last matches, most games first.</summary>
    public static IReadOnlyList<LolChampionGames> TopChampions(LolProfile profile, int count = 3) => profile.Matches
        .Where(match => !IsRemake(match))
        .GroupBy(match => match.ChampionKey, StringComparer.Ordinal)
        .Select(group => new LolChampionGames(group.First().Champion, group.Key, group.Count(), group.Count(match => match.Won),
            (group.Sum(match => match.Kills) + group.Sum(match => match.Assists)) / (double)Math.Max(1, group.Sum(match => match.Deaths))))
        .OrderByDescending(champion => champion.Games).ThenByDescending(champion => champion.Wins).ThenBy(champion => champion.Champion, StringComparer.Ordinal)
        .Take(count).ToArray();

    /// <summary>Games per position, most played first.</summary>
    public static IReadOnlyList<(string Position, int Games, int Wins)> Positions(LolProfile profile) => profile.Matches
        .Where(match => !IsRemake(match) && match.Position is { Length: > 0 })
        .GroupBy(match => match.Position!, StringComparer.Ordinal)
        .Select(group => (group.Key, group.Count(), group.Count(match => match.Won)))
        .OrderByDescending(item => item.Item2).ToArray();

    /// <summary>
    /// The fresh matches added to the ones the card already had (the same match is kept once), newest first, at most
    /// <see cref="KeptMatches"/>.
    /// </summary>
    public static IReadOnlyList<LolMatch> Merge(IEnumerable<LolMatch> fresh, IEnumerable<LolMatch>? previous) => fresh
        .Concat(previous ?? [])
        .DistinctBy(match => match.MatchId, StringComparer.Ordinal)
        .OrderByDescending(match => match.StartedAt)
        .Take(KeptMatches).ToArray();

    /// <summary>
    /// Matches that two or more sharing members played together: the same match id on several members' cards. A member
    /// with two accounts in one match counts once. Newest first.
    /// </summary>
    public static IReadOnlyList<LolTogether> Together(IEnumerable<LolCard> cards)
    {
        var lines = new Dictionary<string, List<(ulong UserId, LolMatch Match)>>(StringComparer.Ordinal);
        foreach (var card in cards.Where(card => card.Shares))
            foreach (var match in card.Profile?.Matches ?? [])
            {
                if (!lines.TryGetValue(match.MatchId, out var players))
                    lines[match.MatchId] = players = [];
                if (players.All(player => player.UserId != card.UserId))
                    players.Add((card.UserId, match));
            }
        return lines.Values.Where(players => players.Count > 1)
            .Select(players => new LolTogether(players[0].Match.MatchId, players[0].Match.StartedAt, players[0].Match.DurationSeconds,
                players[0].Match.QueueId, players))
            .OrderByDescending(match => match.StartedAt).ToArray();
    }

    /// <summary>Per member: games together with other members and how many their side won (remakes left out).</summary>
    public static IReadOnlyDictionary<ulong, WinRecord> WithGroup(IEnumerable<LolTogether> together)
    {
        var result = new Dictionary<ulong, WinRecord>();
        foreach (var match in together.Where(match => match.DurationSeconds >= RemakeSeconds))
            foreach (var (user, line) in match.Players)
            {
                var known = result.GetValueOrDefault(user) ?? new WinRecord(0, 0);
                result[user] = new WinRecord(known.Games + 1, known.Wins + (line.Won ? 1 : 0));
            }
        return result;
    }

    /// <summary>The op.gg page of an account.</summary>
    public static string ProfileUrl(RiotAccount account) =>
        $"https://www.op.gg/summoners/{(Region(account.Region)?.Name ?? account.Region).ToLowerInvariant()}/{Uri.EscapeDataString(account.GameName)}-{Uri.EscapeDataString(account.TagLine)}";

    public static string ChampionImage(string? version, string key) => $"https://ddragon.leagueoflegends.com/cdn/{version ?? Fallback}/img/champion/{key}.png";
    public static string ItemImage(string? version, int item) => $"https://ddragon.leagueoflegends.com/cdn/{version ?? Fallback}/img/item/{item}.png";
    public static string IconImage(string? version, int icon) => $"https://ddragon.leagueoflegends.com/cdn/{version ?? Fallback}/img/profileicon/{icon}.png";
    /// <summary>A known Data Dragon version, for cards saved before the version could be read.</summary>
    public const string Fallback = "14.24.1";
}
