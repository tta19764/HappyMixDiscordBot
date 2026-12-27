using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Guilds;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Stats;

/// <summary>
/// One member's card for one Steam account: whether they share, the account and the cached Dota 2 / CS2 results. A member
/// who shows several accounts (twinks) has one card per account.
/// </summary>
public sealed record PlayerStatsCard(ulong UserId, bool Shares, string? SteamId, CachedStats? Dota, CachedStats? Cs2)
{
    /// <summary>Whether the card is for the member's main Steam account.</summary>
    public bool IsMain { get; init; } = true;
    /// <summary>The member's name for the account, if they gave it one.</summary>
    public string? Label { get; init; }
    public DotaProfile? DotaProfile => GameStats.Read<DotaProfile>(Dota);
    public Cs2Profile? Cs2Profile => SeasonProfile ?? GameStats.Read<Cs2Profile>(Cs2);
    /// <summary>The numbers of one FACEIT season instead of all time.</summary>
    internal Cs2Profile? SeasonProfile { get; init; }
    /// <summary>The season before that one.</summary>
    internal SeasonBefore? Before { get; init; }
    public CachedStats? For(StatsGame game) => game == StatsGame.Dota2 ? Dota : Cs2;
}

/// <param name="Games">The card games this group plays, Dota 2 first.</param>
/// <param name="IsMember">Whether the viewer can share here (members and the organizer).</param>
/// <param name="SteamLinked">Whether the viewer has linked Steam on My games.</param>
public sealed record GroupStats(IReadOnlyList<StatsGame> Games, IReadOnlyList<PlayerStatsCard> Cards, bool YouShare, bool IsMember, bool SteamLinked,
    bool Cs2Enabled, DateTimeOffset Now)
{
    /// <summary>Members who share (a member with twink cards or several Riot accounts counts once).</summary>
    public int Sharing => Cards.Where(card => card.Shares).Select(card => card.UserId)
        .Concat(LolCards.Where(card => card.Shares).Select(card => card.UserId)).Distinct().Count();
    public int MemberCount => Cards.Select(card => card.UserId).Distinct().Count();
    /// <summary>Matches two or more sharing members played together in the last two weeks, newest first.</summary>
    public IReadOnlyList<GroupRecap> Recaps { get; init; } = [];
    /// <summary>Whether recaps are also posted in the group's notification channel.</summary>
    public bool PostRecaps { get; init; }
    /// <summary>The last 7 days, one summary per game with games together.</summary>
    public IReadOnlyList<GroupDigest> Week { get; init; } = [];
    /// <summary>Whether the Monday summary is posted in the group's notification channel.</summary>
    public bool PostDigest { get; init; }
    public bool CanManage { get; init; }
    /// <summary>Pairs of sharing members and their Dota 2 games on the same team (OpenDota peers, all time), most games first.</summary>
    public IReadOnlyList<DotaDuo> Duos { get; init; } = [];
    /// <summary>Per sharing member: matches with at least one other member over <see cref="MatchRecaps.ShowFor"/>, per game.</summary>
    public IReadOnlyDictionary<(ulong UserId, StatsGame Game), WinRecord> WithGroup { get; init; } = new Dictionary<(ulong, StatsGame), WinRecord>();

    /// <summary>
    /// League of Legends cards (when the group plays it): one per shown Riot account of a sharing member, or one empty
    /// card for everyone else.
    /// </summary>
    public IReadOnlyList<LolCard> LolCards { get; init; } = [];
    /// <summary>League of Legends matches two or more sharing members played together, newest first.</summary>
    public IReadOnlyList<LolTogether> LolGames { get; init; } = [];
    public IReadOnlyDictionary<ulong, WinRecord> LolWithGroup { get; init; } = new Dictionary<ulong, WinRecord>();
    /// <summary>Whether the viewer has linked a Riot account on My games.</summary>
    public bool RiotLinked { get; init; }
    /// <summary>Whether League of Legends cards can be fetched (a Riot API key is configured).</summary>
    public bool RiotEnabled { get; init; }
    /// <summary>Other players of the LoL matches found to play ARAM lately: puuid to how many of their last 10 matches.</summary>
    public IReadOnlyDictionary<string, int> LolAram { get; init; } = new Dictionary<string, int>();
}

public sealed record DotaDuo(ulong First, ulong Second, int Games, int Wins);

public sealed record WinRecord(int Games, int Wins);

public sealed record GetGroupStatsQuery(GroupActor Actor, Guid GroupId) : IQuery<GroupStats>;

/// <summary>
/// One game's cards for everyone on the server who shares their stats, for the Members tab of its Game features page.
/// </summary>
/// <param name="MemberIds">The server's members (linked Discord accounts count once).</param>
public sealed record GetServerStatsQuery(ulong GuildId, IReadOnlyCollection<ulong> MemberIds, StatsGame Game) : IQuery<ServerStats>;

/// <summary>
/// The shown accounts of sharing members that have a card for the game: <see cref="Cards"/> for Dota 2 and CS2,
/// <see cref="LolCards"/> for League of Legends. Members who don't share, and accounts without a card yet, are left out.
/// </summary>
/// <param name="Sharing">Sharing members, with a card or not.</param>
public sealed record ServerStats(StatsGame Game, IReadOnlyList<PlayerStatsCard> Cards, IReadOnlyList<LolCard> LolCards, int Sharing, DateTimeOffset Now)
{
    /// <summary>Other players of the LoL matches found to play ARAM lately: puuid to how many of their last 10 matches.</summary>
    public IReadOnlyDictionary<string, int> LolAram { get; init; } = new Dictionary<string, int>();
    /// <summary>Whether CS2 cards can be fetched (a FACEIT key is configured).</summary>
    public bool Cs2Enabled { get; init; }
    /// <summary>CS2: the saved FACEIT matches of the 30 days before, newest first, for each member's match list.</summary>
    public IReadOnlyList<PlayerMatch> Matches { get; init; } = [];
}

/// <summary>
/// Find ARAM players on a match: checks the match's other players (teammates and opponents who aren't linked here) with
/// Riot, within the bot's call budget. Each answer is kept for a day. Only matches on a shared card can be searched.
/// </summary>
public sealed record FindAramPlayersCommand(ulong UserId, string MatchId) : ICommand<AramSearch>;

/// <param name="Checked">Players asked about now.</param>
/// <param name="Aram">The match's other players who played ARAM lately (checked now or before).</param>
/// <param name="Left">Players still to check, after the call budget ran out.</param>
public sealed record AramSearch(int Checked, int Aram, int Left);

/// <summary>
/// The viewer's own sharing choice and cards, for My games and <c>/stats</c>. <see cref="SteamId"/>, <see cref="Dota"/>
/// and <see cref="Cs2"/> are the first shown account's (or the main account's); <see cref="Accounts"/> has every account.
/// </summary>
public sealed record MyStats(bool Shares, string? SteamId, CachedStats? Dota, CachedStats? Cs2, bool Cs2Enabled)
{
    public IReadOnlyList<AccountStats> Accounts { get; init; } = [];
    /// <summary>Every linked Riot account, main first, with its League of Legends card.</summary>
    public IReadOnlyList<RiotStats> Riot { get; init; } = [];
    public bool RiotEnabled { get; init; }
    /// <summary>Other players of the LoL matches found to play ARAM lately: puuid to how many of their last 10 matches.</summary>
    public IReadOnlyDictionary<string, int> LolAram { get; init; } = new Dictionary<string, int>();
    /// <summary>The person's saved FACEIT matches of the 30 days before, newest first.</summary>
    public IReadOnlyList<PlayerMatch> Cs2Matches { get; init; } = [];
}

/// <summary>One linked Riot account with its League of Legends card.</summary>
public sealed record RiotStats(RiotAccount Account, CachedStats? Lol)
{
    public LolProfile? Profile => GameStats.Read<LolProfile>(Lol);
}

/// <summary>Fetches one Riot account's League of Legends card now (after linking it or showing it again).</summary>
public sealed record FetchLolStatsCommand(ulong UserId, string Puuid, ulong? GuildId = null) : ICommand;

/// <summary>One linked Steam account with whether its stats are shown and its cards.</summary>
public sealed record AccountStats(SteamAccount Account, CachedStats? Dota, CachedStats? Cs2)
{
    public string SteamId => Account.SteamId;
    public bool Show => Account.ShowStats;
}

/// <summary>
/// Chooses which of the person's Steam accounts show stats to their groups: some, all or none. None turns sharing off and
/// deletes the saved stats; newly shown accounts are fetched straight away and hidden ones' cards are deleted.
/// </summary>
public sealed record SetStatsAccountsCommand(ulong UserId, IReadOnlyCollection<string> SteamIds, ulong? GuildId = null) : ICommand<MyStats>;

public sealed record GetMyStatsQuery(ulong UserId) : IQuery<MyStats>;

/// <summary>
/// Turns stats sharing on or off for the person's Discord account (all their groups). Turning it on fetches their
/// cards straight away; turning it off deletes the cached cards.
/// </summary>
/// <param name="GuildId">The server the change came from, so lookup problems show in that server's Logs.</param>
public sealed record SetStatsSharingCommand(ulong UserId, bool Share, ulong? GuildId = null) : ICommand<MyStats>;

/// <summary>
/// The bot's own refresh (every 10 minutes): the oldest cards of people who share that are older than
/// <see cref="GameStats.FreshFor"/>, so everyone's cards are about an hour old at most. Returns how many cards were fetched.
/// </summary>
public sealed record RefreshGameStatsCommand(int Limit = 20) : ICommand<int>;

/// <summary>
/// "Refresh me" on a group's Stats tab or the Game features page: the viewer's own cards and matches right now. Cards that
/// loaded fine less than <see cref="GameStats.RefreshAfter"/> ago are kept, so repeated clicks don't call the services again.
/// </summary>
public sealed record RefreshMyStatsCommand(ulong UserId, ulong? GuildId = null) : ICommand<MyStats>;


public static class GameStats
{
    public const string DotaAppId = "570";
    public const string Cs2AppId = "730";
    /// <summary>How long a card counts as fresh: the bot refreshes older cards on its own, so they update every hour.</summary>
    public static readonly TimeSpan FreshFor = TimeSpan.FromHours(1);
    /// <summary>"Refresh me" keeps cards that loaded fine more recently than this.</summary>
    public static readonly TimeSpan RefreshAfter = TimeSpan.FromMinutes(1);
    /// <summary>SteamID64 minus this is Dota's 32-bit account id (used by OpenDota and Dotabuff).</summary>
    public const long SteamIdBase = 76561197960265728;

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>The Elo a FACEIT CS2 level starts at, and where the next one starts (null at level 10).</summary>
    public static (int From, int? To) FaceitLevelRange(int level) => level switch
    {
        <= 1 => (100, 501),
        2 => (501, 751),
        3 => (751, 901),
        4 => (901, 1051),
        5 => (1051, 1201),
        6 => (1201, 1351),
        7 => (1351, 1531),
        8 => (1531, 1751),
        9 => (1751, 2001),
        _ => (2001, null)
    };

    public static int FaceitLevel(int elo) => Enumerable.Range(1, 10).Last(level => level == 1 || FaceitLevelRange(level).From <= elo);

    /// <summary>The card games a group plays, from its Steam games.</summary>
    public static IReadOnlyList<StatsGame> GamesOf(IEnumerable<GroupGame> games)
    {
        games = games.ToArray();
        var appIds = games.Select(game => game.SteamAppId).ToHashSet(StringComparer.Ordinal);
        var result = new List<StatsGame>();
        if (appIds.Contains(DotaAppId)) result.Add(StatsGame.Dota2);
        if (appIds.Contains(Cs2AppId)) result.Add(StatsGame.Cs2);
        if (games.Any(game => LolStats.Is(game.Provider, game.ExternalId, game.Name))) result.Add(StatsGame.Lol);
        return result;
    }

    public static long? DotaAccountId(string? steamId64) =>
        long.TryParse(steamId64, NumberStyles.None, CultureInfo.InvariantCulture, out long id) && id > SteamIdBase ? id - SteamIdBase : null;

    /// <summary>Medal index 1 (Herald) … 8 (Immortal) and stars 0–5, or null when unranked.</summary>
    public static (int Medal, int Stars)? DotaMedal(int? rankTier) =>
        rankTier is >= 10 and <= 85 and var tier && tier / 10 is >= 1 and <= 8 ? (tier / 10, tier % 10) : null;

    /// <summary>Roughly how much MMR one ranked game moves (Dota 2 doesn't make the real number public).</summary>
    public const int MmrPerGame = 25;
    /// <summary>How long the bot keeps a member's daily medal.</summary>
    public const int RankHistoryDays = 90;

    /// <summary>The medal as a count of stars from Herald 0: each medal is 5 stars, so a change reads as "+2 stars".</summary>
    public static int? StarsOf(int? rankTier) => DotaMedal(rankTier) is var (medal, stars) ? (medal - 1) * 5 + Math.Min(stars, 5) : null;

    /// <summary>
    /// The fresh card with the medal history carried over from the previous card: one point per day, the latest of the
    /// day wins, kept for <see cref="RankHistoryDays"/>.
    /// </summary>
    public static DotaProfile WithRankHistory(DotaProfile fresh, DotaProfile? previous, DateOnly today)
    {
        var points = (previous?.RankHistory ?? []).Where(point => point.Day > today.AddDays(-RankHistoryDays) && point.Day < today).ToList();
        if (fresh.RankTier is { } tier)
            points.Add(new DotaRankPoint(today, tier));
        return fresh with { RankHistory = points.OrderBy(point => point.Day).ToArray() };
    }

    /// <summary>
    /// Stars gained (or lost) since the oldest saved medal within <paramref name="days"/> days, and that day. Null when
    /// unranked or there's no earlier day to compare with yet.
    /// </summary>
    public static (int Stars, DateOnly Since)? RankChange(DotaProfile profile, DateOnly today, int days = 30)
    {
        if (StarsOf(profile.RankTier) is not { } now)
            return null;
        var first = profile.RankHistory.FirstOrDefault(point => point.Day >= today.AddDays(-days) && point.Day < today && StarsOf(point.RankTier) is not null);
        return first is null ? null : (now - StarsOf(first.RankTier)!.Value, first.Day);
    }

    /// <summary>An estimate from ranked wins minus losses in the last matches; null without ranked games.</summary>
    public static int? MmrEstimate(DotaRecent? recent) => recent is { RankedGames: > 0 } ranked ? (2 * ranked.RankedWins - ranked.RankedGames) * MmrPerGame : null;

    /// <summary>Pairs of sharing members found in each other's OpenDota peers. Both sides list the same games; the larger count wins.</summary>
    public static IReadOnlyList<DotaDuo> Duos(IEnumerable<PlayerStatsCard> cards)
    {
        var sharing = cards.Where(card => card.Shares && card.DotaProfile is not null).ToArray();
        var userOf = new Dictionary<long, ulong>();
        foreach (var card in sharing)
            if (DotaAccountId(card.SteamId) is { } account)
                userOf.TryAdd(account, card.UserId);
        var pairs = new Dictionary<(ulong, ulong), DotaDuo>();
        foreach (var card in sharing)
            foreach (var peer in card.DotaProfile!.Peers)
            {
                if (!userOf.TryGetValue(peer.AccountId, out ulong other) || other == card.UserId)
                    continue;
                var key = card.UserId < other ? (card.UserId, other) : (other, card.UserId);
                if (!pairs.TryGetValue(key, out var known) || known.Games < peer.Games)
                    pairs[key] = new DotaDuo(key.Item1, key.Item2, peer.Games, peer.Wins);
            }
        return pairs.Values.OrderByDescending(duo => duo.Games).ThenByDescending(duo => duo.Wins).ToArray();
    }

    /// <summary>Per member and game: recaps they were in, and how many their side won.</summary>
    public static Dictionary<(ulong UserId, StatsGame Game), WinRecord> WithGroup(IEnumerable<GroupRecap> recaps)
    {
        var result = new Dictionary<(ulong, StatsGame), WinRecord>();
        foreach (var recap in recaps)
            foreach (var player in recap.Players.DistinctBy(player => player.UserId))
            {
                var known = result.GetValueOrDefault((player.UserId, recap.Game)) ?? new WinRecord(0, 0);
                result[(player.UserId, recap.Game)] = new WinRecord(known.Games + 1, known.Wins + (player.Won ? 1 : 0));
            }
        return result;
    }

    public static T? Read<T>(CachedStats? stats) where T : class
    {
        if (stats?.Payload is not { Length: > 0 } payload)
            return null;
        try
        {
            return JsonSerializer.Deserialize<T>(payload, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static bool IsStale(CachedStats? stats, DateTimeOffset now) => stats is null || now - stats.FetchedAt >= FreshFor;
}

internal sealed partial class GameStatsHandlers(IGameStatsStore store, IGameStatsDirectory directory, IPlayerGameStore players, IAccountLinkStore accountLinks,
    IRiotAccountStore riotAccounts, IRiotDirectory riot, IClock clock, ISender sender, Microsoft.Extensions.Logging.ILogger<GameStatsHandlers> logger) :
    IQueryHandler<GetGroupStatsQuery, GroupStats>, IQueryHandler<GetMyStatsQuery, MyStats>, ICommandHandler<SetStatsSharingCommand, MyStats>,
    ICommandHandler<RefreshGameStatsCommand, int>, ICommandHandler<RefreshMyStatsCommand, MyStats>, ICommandHandler<SetStatsAccountsCommand, MyStats>,
    ICommandHandler<FetchLolStatsCommand>, IQueryHandler<GetServerStatsQuery, ServerStats>, ICommandHandler<FindAramPlayersCommand, AramSearch>
{
    private static readonly ErrorDescriptor AramOff = new("Stats.AramOff", "ARAM players can't be looked up: the bot has no Riot API key.");
    private static readonly ErrorDescriptor AramMatch = new("Stats.AramMatch", "That match isn't on anyone's shared League of Legends card.");
    private static readonly ErrorDescriptor AramBusy = new("Stats.AramBusy",
        "ARAM searches have used up the Riot API calls for now. Try again in a couple of minutes.");

    private static readonly ErrorDescriptor NotFound = new("Stats.NotFound", "That group doesn't exist or you don't have access to it.");

    public async Task<Result<GroupStats>> Handle(GetGroupStatsQuery query, CancellationToken cancellationToken)
    {
        if (await sender.Send(new GetGroupDetailQuery(query.Actor, query.GroupId), cancellationToken) is not { IsSuccess: true, Value: { CanViewRoster: true } detail })
            return Result.Failure<GroupStats>(NotFound);
        var games = GameStats.GamesOf(detail.Games);
        if (games.Count == 0)
            return Result.Failure<GroupStats>(NotFound);

        var links = await accountLinks.LoadAsync(query.Actor.GuildId);
        var members = links.Representatives(detail.Members.Append(detail.Summary.OrganizerId)).ToArray();
        var sharing = await store.ListSharingAsync(members);
        var cached = (await store.ListCachedAsync(members)).ToLookup(item => (item.UserId, item.SteamId));
        var cards = new List<PlayerStatsCard>();
        foreach (ulong member in members)
        {
            // One card per shown account (main first); a member who doesn't share, or shows no account, gets one empty card
            // (a sharing member without a Steam account, who may share League of Legends only, reads "no Steam account").
            var shown = sharing.Contains(member) ? await ShownAsync(member) : [];
            if (shown.Count == 0)
                cards.Add(new PlayerStatsCard(member, sharing.Contains(member) && (await players.ListSteamAsync(member)).Count == 0, null, null, null));
            foreach (var account in shown)
                cards.Add(new PlayerStatsCard(member, true, account.SteamId,
                    cached[(member, account.SteamId)].FirstOrDefault(item => item.Game == StatsGame.Dota2),
                    cached[(member, account.SteamId)].FirstOrDefault(item => item.Game == StatsGame.Cs2))
                { IsMain = account.IsMain, Label = account.Label });
        }

        // League of Legends: one card per shown Riot account; members without one get an empty card.
        var lolCards = new List<LolCard>();
        if (games.Contains(StatsGame.Lol))
            foreach (ulong member in members)
            {
                bool shares = sharing.Contains(member);
                var shown = shares ? await ShownRiotAsync(member) : [];
                if (shown.Count == 0)
                    lolCards.Add(new LolCard(member, shares, null, null));
                foreach (var account in shown)
                    lolCards.Add(new LolCard(member, true, account, cached[(member, account.Puuid)].FirstOrDefault(item => item.Game == StatsGame.Lol)));
            }
        var lolGames = LolStats.Together(lolCards);

        // Sharing and Steam belong to the Discord account itself, like My games.
        ulong viewer = query.Actor.UserId;
        bool isMember = links.Includes(detail.Members, query.Actor.UserId) || links.Same(detail.Summary.OrganizerId, query.Actor.UserId);
        var now = clock.UtcNow;
        var sharers = cards.Where(card => card.Shares).Select(card => card.UserId).Distinct().ToArray();
        var together = MatchRecaps.Find(query.GroupId, sharers, await store.ListMatchesAsync(sharers, now - MatchRecaps.ShowFor), games);
        var shownRecaps = MatchRecaps.Shown(together);
        var recaps = MatchRecaps.WithDetails(shownRecaps,
            await store.ListMatchDetailsAsync(shownRecaps.Select(recap => (recap.Game, recap.MatchId)).ToArray()));
        return new GroupStats(games, cards, (await store.ListSharingAsync([viewer])).Contains(viewer), isMember,
            await players.GetSteamAsync(viewer) is not null, directory.Cs2Enabled, now)
        {
            Recaps = recaps,
            PostRecaps = await store.GetRecapChannelAsync(query.Actor.GuildId, query.GroupId),
            Week = WeeklyDigests.Build(together.Where(recap => now - recap.StartedAt < TimeSpan.FromDays(7))),
            PostDigest = await store.GetDigestChannelAsync(query.Actor.GuildId, query.GroupId),
            CanManage = detail.Summary.CanManage,
            Duos = GameStats.Duos(cards),
            WithGroup = GameStats.WithGroup(together),
            LolCards = lolCards,
            LolGames = lolGames.Where(match => now - match.StartedAt < MatchRecaps.ShowFor).ToArray(),
            LolWithGroup = LolStats.WithGroup(lolGames.Where(match => now - match.StartedAt < MatchRecaps.ShowFor)),
            RiotLinked = (await riotAccounts.ListAsync(viewer)).Count > 0,
            RiotEnabled = riot.Enabled,
            LolAram = await CheckedAramAsync(lolCards.Select(card => card.Profile))
        };
    }

    public async Task<Result<ServerStats>> Handle(GetServerStatsQuery query, CancellationToken cancellationToken)
    {
        var links = await accountLinks.LoadAsync(query.GuildId);
        var members = links.Representatives(query.MemberIds).Distinct().ToArray();
        var sharing = await store.ListSharingAsync(members);
        var sharers = members.Where(sharing.Contains).ToArray();
        var cached = (await store.ListCachedAsync(sharers)).ToLookup(item => (item.UserId, item.SteamId));
        var cards = new List<PlayerStatsCard>();
        var lolCards = new List<LolCard>();
        foreach (ulong member in sharers)
        {
            if (query.Game == StatsGame.Lol)
            {
                foreach (var account in await ShownRiotAsync(member))
                    if (cached[(member, account.Puuid)].FirstOrDefault(item => item.Game == StatsGame.Lol) is { } lol)
                        lolCards.Add(new LolCard(member, true, account, lol));
                continue;
            }
            foreach (var account in await ShownAsync(member))
            {
                var dota = cached[(member, account.SteamId)].FirstOrDefault(item => item.Game == StatsGame.Dota2);
                var cs2 = cached[(member, account.SteamId)].FirstOrDefault(item => item.Game == StatsGame.Cs2);
                if ((query.Game == StatsGame.Dota2 ? dota : cs2) is not null)
                    cards.Add(new PlayerStatsCard(member, true, account.SteamId, dota, cs2) { IsMain = account.IsMain, Label = account.Label });
            }
        }
        return new ServerStats(query.Game, cards, lolCards, sharers.Length, clock.UtcNow)
        {
            LolAram = await CheckedAramAsync(lolCards.Select(card => card.Profile)),
            Cs2Enabled = directory.Cs2Enabled,
            Matches = query.Game == StatsGame.Cs2 && cards.Count > 0
                ? (await store.ListMatchesAsync(cards.Select(card => card.UserId).Distinct().ToArray(), clock.UtcNow.AddDays(-30)))
                    .Where(match => match.Game == StatsGame.Cs2).OrderByDescending(match => match.StartedAt).ToArray()
                : []
        };
    }

    public async Task<Result<MyStats>> Handle(GetMyStatsQuery query, CancellationToken cancellationToken) => await MineAsync(query.UserId);

    public async Task<Result<MyStats>> Handle(SetStatsSharingCommand command, CancellationToken cancellationToken)
    {
        await store.SetSharingAsync(command.UserId, command.Share, clock.UtcNow);
        if (!command.Share)
        {
            await store.RemoveCachedAsync(command.UserId);
            await store.RemoveMatchesAsync(command.UserId);
            return await MineAsync(command.UserId);
        }
        // Turning sharing on shows the accounts chosen before, or every account when none was chosen.
        var accounts = await players.ListSteamAsync(command.UserId);
        if (accounts.Count > 0 && accounts.All(account => !account.ShowStats))
            foreach (var account in accounts)
                await players.SaveSteamAsync(account with { ShowStats = true });
        foreach (var account in await ShownAsync(command.UserId))
            await FetchAsync(command.UserId, account.SteamId, command.GuildId, cancellationToken);
        var riotLinked = await riotAccounts.ListAsync(command.UserId);
        if (riotLinked.Count > 0 && riotLinked.All(account => !account.ShowStats))
            foreach (var account in riotLinked)
                await riotAccounts.SaveAsync(account with { ShowStats = true });
        foreach (var account in await ShownRiotAsync(command.UserId))
            await FetchLolAsync(account, command.GuildId, cancellationToken);
        return await MineAsync(command.UserId);
    }

    public async Task<Result> Handle(FetchLolStatsCommand command, CancellationToken cancellationToken)
    {
        if ((await riotAccounts.ListAsync(command.UserId)).FirstOrDefault(account => account.Puuid == command.Puuid) is not { } account)
            return Result.Failure(new ErrorDescriptor("Players.RiotNotLinked", "That Riot account isn’t linked to you."));
        await FetchLolAsync(account, command.GuildId, cancellationToken);
        return Result.Success();
    }

    /// <summary>The person's Riot accounts whose stats are shown, main first.</summary>
    private async Task<IReadOnlyList<RiotAccount>> ShownRiotAsync(ulong userId) =>
        (await riotAccounts.ListAsync(userId)).Where(account => account.ShowStats).ToArray();

    /// <summary>
    /// Fetches one Riot account's card. Matches already on the previous card aren't asked for again; the fresh ones are
    /// added to them, so the card keeps the last <see cref="LolStats.KeptMatches"/>.
    /// </summary>
    private async Task<int> FetchLolAsync(RiotAccount account, ulong? guildId, CancellationToken cancellationToken)
    {
        if (!riot.Enabled)
            return 0;
        var now = clock.UtcNow;
        var previous = (await store.ListCachedAsync([account.UserId])).Where(item => item.SteamId == account.Puuid).ToArray();
        var before = GameStats.Read<LolProfile>(previous.FirstOrDefault(item => item.Game == StatsGame.Lol));
        var fetch = await riot.GetLolAsync(account.Puuid, account.Region, before, cancellationToken);
        if (fetch.Profile is { } fresh)
            fetch = fetch with { Profile = fresh with { Matches = LolStats.Merge(fresh.Matches, before?.Matches) } };
        await SaveAsync(account.UserId, account.Puuid, guildId, StatsGame.Lol, fetch, previous, now);
        return 1;
    }

    public async Task<Result<MyStats>> Handle(SetStatsAccountsCommand command, CancellationToken cancellationToken)
    {
        var accounts = await players.ListSteamAsync(command.UserId);
        var chosen = command.SteamIds.Where(id => accounts.Any(account => account.SteamId == id)).ToHashSet(StringComparer.Ordinal);
        if (chosen.Count == 0 && (await ShownRiotAsync(command.UserId)).Count == 0)
        {
            // None and no Riot account shown: sharing off, like the switch.
            await store.SetSharingAsync(command.UserId, false, clock.UtcNow);
            await store.RemoveCachedAsync(command.UserId);
            await store.RemoveMatchesAsync(command.UserId);
            foreach (var account in accounts.Where(account => account.ShowStats))
                await players.SaveSteamAsync(account with { ShowStats = false });
            return await MineAsync(command.UserId);
        }
        bool wasSharing = (await store.ListSharingAsync([command.UserId])).Contains(command.UserId);
        await store.SetSharingAsync(command.UserId, true, clock.UtcNow);
        foreach (var account in accounts)
        {
            bool show = chosen.Contains(account.SteamId);
            if (account.ShowStats != show)
                await players.SaveSteamAsync(account with { ShowStats = show });
            if (!show)
                await store.RemoveCachedAsync(command.UserId, account.SteamId);
            else if (!wasSharing || !account.ShowStats)
                await FetchAsync(command.UserId, account.SteamId, command.GuildId, cancellationToken);
        }
        return await MineAsync(command.UserId);
    }

    /// <summary>The person's accounts whose stats are shown, main first.</summary>
    private async Task<IReadOnlyList<SteamAccount>> ShownAsync(ulong userId) =>
        (await players.ListSteamAsync(userId)).Where(account => account.ShowStats).ToArray();

    public async Task<Result<MyStats>> Handle(RefreshMyStatsCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        if (!(await store.ListSharingAsync([command.UserId])).Contains(command.UserId))
            return await MineAsync(command.UserId);
        var cards = await store.ListCachedAsync([command.UserId]);
        bool any = false;
        foreach (var account in await ShownAsync(command.UserId))
        {
            var mine = cards.Where(card => card.SteamId == account.SteamId).ToArray();
            bool justLoaded = mine.Length > 0 && mine.All(card => card.Status != StatsStatus.Error && now - card.FetchedAt < GameStats.RefreshAfter);
            if (justLoaded)
                continue;
            await FetchAsync(command.UserId, account.SteamId, command.GuildId, cancellationToken);
            any = true;
        }
        foreach (var account in await ShownRiotAsync(command.UserId))
        {
            var card = cards.FirstOrDefault(card => card.SteamId == account.Puuid && card.Game == StatsGame.Lol);
            if (card is not null && card.Status != StatsStatus.Error && now - card.FetchedAt < GameStats.RefreshAfter)
                continue;
            await FetchLolAsync(account, command.GuildId, cancellationToken);
        }
        if (any)
        {
            await sender.Send(new RefreshPlayerMatchesCommand(command.UserId, command.GuildId), cancellationToken);
            await sender.Send(new ReadFaceitMatchesCommand(3, command.UserId), cancellationToken);
        }
        return await MineAsync(command.UserId);
    }

    public async Task<Result<int>> Handle(RefreshGameStatsCommand command, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var sharers = await store.ListAllSharingAsync();
        var cached = (await store.ListCachedAsync(sharers)).ToLookup(item => (item.UserId, item.SteamId));
        // Every shown account of every sharer, oldest card first; an account with no card yet counts as oldest.
        var accounts = new List<(ulong User, string SteamId, DateTimeOffset? Oldest)>();
        foreach (ulong user in sharers)
            foreach (var account in await ShownAsync(user))
            {
                var cards = cached[(user, account.SteamId)];
                if (GameStats.IsStale(cards.FirstOrDefault(card => card.Game == StatsGame.Dota2), now)
                    || directory.Cs2Enabled && GameStats.IsStale(cards.FirstOrDefault(card => card.Game == StatsGame.Cs2), now))
                    accounts.Add((user, account.SteamId, cards.Select(card => (DateTimeOffset?)card.FetchedAt).Min()));
            }
        // Riot accounts take turns with Steam accounts by the age of their card.
        var lol = new List<(RiotAccount Account, DateTimeOffset? Oldest)>();
        if (riot.Enabled)
            foreach (ulong user in sharers)
                foreach (var account in await ShownRiotAsync(user))
                {
                    var card = cached[(user, account.Puuid)].FirstOrDefault(item => item.Game == StatsGame.Lol);
                    if (GameStats.IsStale(card, now))
                        lol.Add((account, card?.FetchedAt));
                }
        var queue = accounts.Select(item => (Steam: item.SteamId, User: item.User, Riot: (RiotAccount?)null, item.Oldest))
            .Concat(lol.Select(item => (Steam: "", User: item.Account.UserId, Riot: (RiotAccount?)item.Account, item.Oldest)))
            .OrderBy(item => item.Oldest ?? DateTimeOffset.MinValue).Take(Math.Max(1, command.Limit)).ToArray();
        int fetched = 0;
        foreach (var (steamId, user, riotAccount, _) in queue)
        {
            if (riotAccount is not null)
            {
                fetched += await FetchLolAsync(riotAccount, null, cancellationToken);
                continue;
            }
            // Without an OpenDota key the day's budget is shared with Refresh clicks; the rest waits for tomorrow.
            if (!directory.BackgroundBudgetLeft)
                continue;
            fetched += await FetchAsync(user, steamId, null, cancellationToken);
        }
        return fetched;
    }

    /// <summary>Fetches both cards. A failed fetch keeps the previous good card's data and only marks the error.</summary>
    private async Task<int> FetchAsync(ulong userId, string steamId, ulong? guildId, CancellationToken cancellationToken)
    {
        var now = clock.UtcNow;
        var previous = (await store.ListCachedAsync([userId])).Where(item => item.SteamId == steamId).ToArray();
        int fetched = 0;
        var dota = await directory.GetDotaAsync(steamId, cancellationToken);
        // OpenDota only knows today's medal: the history of earlier days is carried over from the previous card.
        if (dota.Profile is { } fresh)
            dota = dota with
            {
                Profile = GameStats.WithRankHistory(fresh, GameStats.Read<DotaProfile>(previous.FirstOrDefault(item => item.Game == StatsGame.Dota2)),
                    DateOnly.FromDateTime(now.UtcDateTime))
            };
        await SaveAsync(userId, steamId, guildId, StatsGame.Dota2, dota, previous, now);
        fetched++;
        if (directory.Cs2Enabled)
        {
            var cs2 = await directory.GetCs2Async(steamId, cancellationToken);
            if (cs2.Profile is { } card)
                cs2 = cs2 with
                {
                    Profile = Faceit.WithEloHistory(card, GameStats.Read<Cs2Profile>(previous.FirstOrDefault(item => item.Game == StatsGame.Cs2)),
                        DateOnly.FromDateTime(now.UtcDateTime))
                };
            await SaveAsync(userId, steamId, guildId, StatsGame.Cs2, cs2, previous, now);
            fetched++;
        }
        return fetched;
    }

    private async Task SaveAsync<T>(ulong userId, string steamId, ulong? guildId, StatsGame game, StatsFetch<T> fetch, IReadOnlyList<CachedStats> previous, DateTimeOffset now)
        where T : class
    {
        string? payload = fetch.Profile is null ? null : JsonSerializer.Serialize(fetch.Profile, GameStats.Json);
        var before = previous.FirstOrDefault(item => item.Game == game);
        // A failed lookup (also one that timed out) keeps the earlier numbers and when they were read.
        DateTimeOffset? succeeded = fetch.Status switch
        {
            StatsStatus.Ok => now,
            StatsStatus.Error => before?.SucceededAt ?? (before is { Status: StatsStatus.Ok } ? before.FetchedAt : null),
            _ => null
        };
        if (fetch.Status == StatsStatus.Error)
            payload = before?.Payload;
        // Errors are warnings; "no public data" and "no FACEIT account" are the player's own settings, so information.
        // The server id goes in a scope, so the entry shows in that server's Logs (without one it is bot-wide).
        using (guildId is { } guild ? logger.BeginScope(new Dictionary<string, object> { ["GuildId"] = guild }) : null)
        {
            if (fetch.Status == StatsStatus.Error)
                LogStatsFailed(logger, game, userId, fetch.Reason ?? "unknown");
            else if (fetch.Status != StatsStatus.Ok)
                LogStatsMissing(logger, game, userId, fetch.Reason ?? "no data");
        }
        await store.SaveCachedAsync(new CachedStats(userId, game, fetch.Status, payload, now, fetch.Status == StatsStatus.Ok ? null : fetch.Reason)
        {
            SteamId = steamId,
            SucceededAt = succeeded
        });
    }

    [Microsoft.Extensions.Logging.LoggerMessage(Level = Microsoft.Extensions.Logging.LogLevel.Warning,
        Message = "{Game} stats for {UserId} couldn't be loaded: {Reason}")]
    private static partial void LogStatsFailed(Microsoft.Extensions.Logging.ILogger logger, StatsGame game, ulong userId, string reason);

    [Microsoft.Extensions.Logging.LoggerMessage(Level = Microsoft.Extensions.Logging.LogLevel.Information,
        Message = "{Game} stats for {UserId} have no data: {Reason}")]
    private static partial void LogStatsMissing(Microsoft.Extensions.Logging.ILogger logger, StatsGame game, ulong userId, string reason);

    private async Task<MyStats> MineAsync(ulong userId)
    {
        var cached = await store.ListCachedAsync([userId]);
        var accounts = (await players.ListSteamAsync(userId)).Select(account => new AccountStats(account,
            cached.FirstOrDefault(item => item.SteamId == account.SteamId && item.Game == StatsGame.Dota2),
            cached.FirstOrDefault(item => item.SteamId == account.SteamId && item.Game == StatsGame.Cs2))).ToArray();
        bool shares = (await store.ListSharingAsync([userId])).Contains(userId);
        // The single-card fields (Discord /stats, older callers) follow the first shown account, or the main one.
        var first = accounts.FirstOrDefault(account => shares && account.Show) ?? accounts.FirstOrDefault();
        var riotLinked = (await riotAccounts.ListAsync(userId))
            .Select(account => new RiotStats(account, cached.FirstOrDefault(item => item.SteamId == account.Puuid && item.Game == StatsGame.Lol))).ToArray();
        return new MyStats(shares, first?.SteamId, first?.Dota, first?.Cs2, directory.Cs2Enabled)
        {
            Accounts = accounts, Riot = riotLinked, RiotEnabled = riot.Enabled,
            LolAram = await CheckedAramAsync(riotLinked.Select(item => item.Profile)),
            Cs2Matches = shares && accounts.Any(account => account.Cs2 is not null)
                ? (await store.ListMatchesAsync([userId], clock.UtcNow.AddDays(-30))).Where(match => match.Game == StatsGame.Cs2)
                    .OrderByDescending(match => match.StartedAt).ToArray()
                : []
        };
    }

    /// <summary>The checked other players of these cards' matches who played ARAM in their latest matches.</summary>
    private async Task<IReadOnlyDictionary<string, int>> CheckedAramAsync(IEnumerable<LolProfile?> profiles)
    {
        var players = LolStats.MatchPlayers(profiles);
        if (players.Count == 0)
            return new Dictionary<string, int>();
        return (await riotAccounts.ListAramAsync(players)).Values.Where(check => check.AramGames > 0)
            .ToDictionary(check => check.Puuid, check => check.AramGames, StringComparer.Ordinal);
    }

    public async Task<Result<AramSearch>> Handle(FindAramPlayersCommand command, CancellationToken cancellationToken)
    {
        if (!riot.Enabled)
            return Result.Failure<AramSearch>(AramOff);
        // The match on a shared card (any sharer's, as the Members tab shows them all), with its players.
        var sharers = await store.ListAllSharingAsync();
        var lolCards = (await store.ListCachedAsync(sharers)).Where(card => card.Game == StatsGame.Lol).ToArray();
        var match = lolCards.Select(GameStats.Read<LolProfile>).OfType<LolProfile>().SelectMany(profile => profile.Matches)
            .FirstOrDefault(item => item.MatchId == command.MatchId && item.Players.Count > 0);
        if (match is null || LolStats.RegionOfMatch(match.MatchId) is not { } region)
            return Result.Failure<AramSearch>(AramMatch);

        // Linked accounts have their own cards (and label); the rest are checked once a day.
        var linked = lolCards.Select(card => card.SteamId).OfType<string>().ToHashSet(StringComparer.Ordinal);
        var others = match.Players.Select(player => player.Puuid).Where(puuid => puuid.Length > 0 && !linked.Contains(puuid)).Distinct().ToArray();
        var now = clock.UtcNow;
        var checks = (await riotAccounts.ListAramAsync(others)).ToDictionary();
        var due = others.Where(puuid => !checks.TryGetValue(puuid, out var check) || now - check.CheckedAt >= LolStats.AramCheckedFor).ToArray();
        int budget = LolStats.AramPlayersPerWindow - await riotAccounts.CountAramChecksAsync(now - LolStats.AramBudgetWindow);
        if (due.Length > 0 && budget <= 0)
            return Result.Failure<AramSearch>(AramBusy);

        int done = 0;
        foreach (string puuid in due.Take(Math.Max(0, budget)))
        {
            if (await riot.CountAramAsync(puuid, region, cancellationToken) is not { } games)
                break;
            var check = new LolAramCheck(puuid, games, now);
            await riotAccounts.SaveAramAsync(check);
            checks[puuid] = check;
            done++;
        }
        return new AramSearch(done, others.Count(puuid => checks.TryGetValue(puuid, out var check) && check.AramGames > 0), due.Length - done);
    }
}
