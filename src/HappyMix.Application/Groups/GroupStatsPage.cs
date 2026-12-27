using System.Globalization;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Players;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Guilds;
using HappyMix.Application.Home;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;
using MediatR;

namespace HappyMix.Application.Groups;

/// <summary>A number on a card or in a scoreboard.</summary>
public enum StatNumber { Kda, KillDeath, DamagePerRound, Headshots, Mvps, GoldPerMinute, XpPerMinute, NetWorth, LastHits, Denies, HeroDamage, CreepsPerMinute, Creeps, Gold, Damage }

public sealed record StatValue(StatNumber Kind, double Value);

/// <summary>Why a card has no numbers, or <see cref="Ready"/>.</summary>
/// <remarks><see cref="NoMatches"/>: none in the chosen season.</remarks>
public enum StatCardState { Ready, NotShared, NoAccount, Private, Waiting, Failed, TurnedOff, NoMatches }

/// <summary>A hero, champion or map with its games.</summary>
public sealed record StatPick(string Name, string? ImageUrl, int Games, double? WinRate, ulong? MostBy = null);

public sealed record StatPair(ulong First, ulong Second, int Games, int Wins);

public sealed record StatLink(string Name, string Url);

/// <param name="Label">The account's name, when the member shows several.</param>
/// <param name="Role">A Dota 2 position or lane, or a League of Legends position, as its service writes it.</param>
/// <param name="AllTime">The games are all the member's games on the service, not the last ones.</param>
/// <param name="Form">Newest first: W or L.</param>
/// <param name="Streak">Positive: wins in a row; negative: losses in a row.</param>
/// <param name="AramGames">League of Legends: ARAM among the last ten games.</param>
/// <param name="Before">CS2: the FACEIT season before the chosen one, to compare with.</param>
public sealed record GroupStatsCard(ulong UserId, string? Label, StatCardState State, HomeDota? Dota, HomeCs2? Cs2, HomeLol? Lol, string? Role, bool AllTime,
    int Games, int? Wins, double? WinRate, string Form, int Streak, IReadOnlyList<StatValue> Numbers, IReadOnlyList<StatPick> Top, int WithGroupGames, int WithGroupWins,
    IReadOnlyList<StatPair> BestWith, int RankedGames, int PartyGames, int AramGames, IReadOnlyList<StatLink> Links, DateTimeOffset? UpdatedAt,
    SeasonBefore? Before = null);

/// <param name="UserId">Set for the group's members.</param>
/// <param name="Name">The game name of someone else, when it isn't private.</param>
/// <param name="Ours">On the side the members played for.</param>
public sealed record GroupMatchPlayer(ulong? UserId, string? Name, bool Ours, string? Pick, string? ImageUrl, int Kills, int Deaths, int Assists,
    IReadOnlyList<StatValue> Numbers, int AramGames);

/// <param name="Won">Null when members played against each other.</param>
/// <param name="Map">CS2: the map.</param>
/// <param name="Mode">Dota 2: a mode code like all_pick. League of Legends: the queue's number.</param>
/// <param name="Kind">ranked, normal, turbo, aram, arena or other.</param>
/// <param name="Whole">Everyone in the match is listed, not only the members.</param>
public sealed record GroupMatch(string Id, bool? Won, string? Map, string? Mode, string? Kind, DateTimeOffset StartedAt, int Seconds, int? OurScore, int? TheirScore,
    bool Whole, IReadOnlyList<GroupMatchPlayer> Players);

/// <summary>One game's page: totals of the games together over the last 30 days or the chosen season, cards, picks, pairs and matches.</summary>
/// <param name="Season">CS2: which FACEIT season this is; null without a FACEIT card.</param>
public sealed record GroupStatsPage(StatsGame Game, int Won, int Lost, int BestStreak, int AverageSeconds, double AverageMembers, IReadOnlyList<GroupStatsCard> Cards,
    IReadOnlyList<StatPick> Picks, IReadOnlyList<StatPair> Pairs, IReadOnlyList<GroupMatch> Matches, SeasonChoice? Season = null);

/// <param name="RiotLinked">The reader has linked a Riot account; same for Steam.</param>
public sealed record GroupStatsPages(IReadOnlyList<GroupStatsPage> Games, bool YouShare, bool IsMember, bool SteamLinked, bool RiotLinked);

/// <param name="Matches">The latest ones, newest first.</param>
/// <param name="Season">CS2: which FACEIT season this is; null without a FACEIT card.</param>
public sealed record MyStatsPage(StatsGame Game, IReadOnlyList<GroupStatsCard> Cards, IReadOnlyList<GroupMatch> Matches, SeasonChoice? Season = null);

/// <param name="Id">A Steam or Riot account.</param>
/// <param name="Shown">Its stats are shown while the person shares stats.</param>
public sealed record MyStatsAccount(string Id, bool OnSteam, string Name, bool IsMain, bool Shown);

/// <param name="Games">The games the shown accounts can have stats in; none while nothing is shared.</param>
public sealed record MyStatsPages(bool Shares, IReadOnlyList<MyStatsAccount> Accounts, IReadOnlyList<MyStatsPage> Games);

/// <summary>One's own cards and latest matches, drawn like those on a group's Stats tab.</summary>
/// <param name="Season">For CS2: a FACEIT season's number or <see cref="SeasonStats.AllTime"/>; null for the usual one.</param>
public sealed record GetMyStatsPagesQuery(ulong UserId, string? Season = null) : IQuery<MyStatsPages>;

/// <param name="Season">For CS2, like in <see cref="GetMyStatsPagesQuery"/>.</param>
public sealed record GetGroupStatsPagesQuery(GroupActor Actor, Guid GroupId, string? Season = null) : IQuery<GroupStatsPages>;

internal sealed partial class GroupStatsPageHandler(ISender sender, IGameStatsStore store, ISteamDirectory steam, IClock clock)
    : IQueryHandler<GetGroupStatsPagesQuery, GroupStatsPages>, IQueryHandler<GetMyStatsPagesQuery, MyStatsPages>
{
    private const int TopPicks = 3, Partners = 2, OwnMatches = 20, SeasonMatches = 300;

    public async Task<Result<GroupStatsPages>> Handle(GetGroupStatsPagesQuery query, CancellationToken cancellationToken)
    {
        var found = await sender.Send(new GetGroupStatsQuery(query.Actor, query.GroupId), cancellationToken);
        if (found.IsFailure)
            return Result.Failure<GroupStatsPages>(found.Error);
        var stats = found.Value;
        var pages = new List<GroupStatsPage>();
        foreach (var game in stats.Games)
        {
            var season = game == StatsGame.Cs2 ? await SeasonStats.ViewAsync(store, stats.Cards, query.Season, stats.Now) : null;
            pages.Add(Page(season?.Season is null ? stats : await SeasonAsync(stats, query.GroupId, season), game) with { Season = season?.Choice });
        }
        return new GroupStatsPages(pages, stats.YouShare, stats.IsMember, stats.SteamLinked, stats.RiotLinked);
    }

    /// <summary>The same members with their numbers and games together of one FACEIT season.</summary>
    private async Task<GroupStats> SeasonAsync(GroupStats stats, Guid groupId, SeasonView season)
    {
        var together = MatchRecaps.Find(groupId, season.Cards.Where(card => card.Shares).Select(card => card.UserId).Distinct().ToArray(), season.Matches, [StatsGame.Cs2]);
        return stats with { Cards = season.Cards, WithGroup = GameStats.WithGroup(together), Recaps = await DetailedAsync(together.Take(SeasonMatches)) };
    }

    private async Task<IReadOnlyList<GroupRecap>> DetailedAsync(IEnumerable<GroupRecap> recaps)
    {
        var shown = recaps.ToArray();
        return MatchRecaps.WithDetails(shown, shown.Length == 0 ? new Dictionary<(StatsGame, string), MatchDetail>()
            : await store.ListMatchDetailsAsync(shown.Select(match => (match.Game, match.MatchId)).ToArray()));
    }

    public async Task<Result<MyStatsPages>> Handle(GetMyStatsPagesQuery query, CancellationToken cancellationToken)
    {
        ulong user = query.UserId;
        var mine = (await sender.Send(new GetMyStatsQuery(user), cancellationToken)).Value;
        var personas = mine.Accounts.Count == 0 ? new Dictionary<string, SteamPersona>()
            : await steam.GetPersonasAsync(mine.Accounts.Select(account => account.SteamId).ToArray(), cancellationToken);
        string Name(SteamAccount account) => account.Label ?? personas.GetValueOrDefault(account.SteamId)?.Name ?? account.SteamId;
        MyStatsAccount[] accounts = [.. mine.Accounts.Select(item => new MyStatsAccount(item.SteamId, true, Name(item.Account), item.Account.IsMain, item.Show)),
            .. mine.Riot.Select(item => new MyStatsAccount(item.Account.Puuid, false, item.Account.RiotId, item.Account.IsMain, item.Account.ShowStats))];
        if (!mine.Shares)
            return new MyStatsPages(false, accounts, []);
        var shown = mine.Accounts.Where(item => item.Show).ToArray();
        var riot = mine.Riot.Where(item => item.Account.ShowStats).ToArray();
        StatsGame[] games = [.. shown.Length > 0 ? new[] { StatsGame.Dota2, StatsGame.Cs2 } : [], .. riot.Length > 0 ? new[] { StatsGame.Lol } : []];
        // A group of one.
        var stats = new GroupStats(games, shown.Select(item => new PlayerStatsCard(user, true, item.SteamId, item.Dota, item.Cs2) { IsMain = item.Account.IsMain, Label = Name(item.Account) }).ToArray(),
            true, true, mine.Accounts.Count > 0, mine.Cs2Enabled, clock.UtcNow)
        {
            LolCards = riot.Select(item => new LolCard(user, true, item.Account, item.Lol)).ToArray(), RiotEnabled = mine.RiotEnabled, RiotLinked = mine.Riot.Count > 0, LolAram = mine.LolAram
        };
        var saved = shown.Length == 0 ? [] : await store.ListMatchesAsync([user], clock.UtcNow.AddDays(-30));
        var season = await SeasonStats.ViewAsync(store, stats.Cards, query.Season, stats.Now);
        if (season?.Season is not null)
            saved = [.. saved.Where(match => match.Game != StatsGame.Cs2), .. season.Matches];
        string? version = stats.LolCards.Select(card => card.Profile?.DataVersion).FirstOrDefault(value => value is not null);
        IEnumerable<GroupMatch> Matches(StatsGame game) => game == StatsGame.Lol
            ? stats.LolCards.SelectMany(card => card.Profile?.Matches ?? []).Where(match => !LolStats.IsRemake(match)).DistinctBy(match => match.MatchId)
                .Select(match => FromLol(new LolTogether(match.MatchId, match.StartedAt, match.DurationSeconds, match.QueueId, [(user, match)]), stats, version))
            : saved.Where(match => match.Game == game).DistinctBy(match => match.MatchId)
                .Select(match => FromRecap(new GroupRecap(Guid.Empty, game, match.MatchId, match.StartedAt, match.DurationSeconds, [match])));
        return new MyStatsPages(true, accounts, games.Select(game => new MyStatsPage(game,
            game == StatsGame.Lol ? stats.LolCards.Select(card => Card(card, stats, [], version)).ToArray() : (game == StatsGame.Cs2 && season is not null ? season.Cards : stats.Cards).Select(card => Card(card, game, stats, [])).ToArray(),
            Matches(game).OrderByDescending(match => match.StartedAt).Take(OwnMatches).ToArray(), game == StatsGame.Cs2 ? season?.Choice : null)).ToArray());
    }

    private static GroupStatsPage Page(GroupStats stats, StatsGame game)
    {
        string? version = stats.LolCards.Select(card => card.Profile?.DataVersion).FirstOrDefault(value => value is not null);
        var matches = game == StatsGame.Lol ? stats.LolGames.Where(match => match.DurationSeconds >= LolStats.RemakeSeconds).Select(match => FromLol(match, stats, version)).ToArray()
            : stats.Recaps.Where(recap => recap.Game == game).Select(FromRecap).ToArray();
        var pairs = Pairs(matches);
        var cards = game == StatsGame.Lol ? stats.LolCards.Select(card => Card(card, stats, pairs, version)) : stats.Cards.Select(card => Card(card, game, stats, pairs));
        var decided = matches.Where(match => match.Won is not null).OrderBy(match => match.StartedAt).ToArray();
        return new GroupStatsPage(game, decided.Count(match => match.Won == true), decided.Count(match => match.Won == false), BestStreak(decided),
            matches.Length == 0 ? 0 : (int)matches.Average(match => match.Seconds), matches.Length == 0 ? 0 : matches.Average(match => match.Players.Count(player => player.UserId is not null)),
            cards.OrderBy(card => card.State == StatCardState.Ready ? 0 : 1).ThenByDescending(Strength).ThenByDescending(card => card is { Cs2: not null, AllTime: false } ? card.Games : 0).ThenBy(card => card.UserId).ToArray(), Picks(matches), pairs, matches);
    }

    private static int BestStreak(IEnumerable<GroupMatch> oldestFirst)
    {
        int best = 0, current = 0;
        foreach (var match in oldestFirst)
            best = Math.Max(best, current = match.Won == true ? current + 1 : 0);
        return best;
    }

    private static double Strength(GroupStatsCard card) => card switch
    {
        { Dota: { Medal: { } medal } dota } => medal * 10 + dota.Stars,
        { Cs2: { } cs2 } => cs2.Elo ?? 0,
        { Lol: { Tier: { } tier } lol } => LolStats.Score(new LolRank("", tier, lol.Division, lol.Points, 0, 0)),
        _ => -1
    };

    /// <summary>Members on the same side of a match, by pair: the best results first, pairs with few games last.</summary>
    internal static IReadOnlyList<StatPair> Pairs(IEnumerable<GroupMatch> matches)
    {
        const int enough = 5;
        var counts = new Dictionary<(ulong, ulong), (int Games, int Wins)>();
        foreach (var match in matches.Where(match => match.Won is not null))
        {
            var members = match.Players.Select(player => player.UserId).OfType<ulong>().Distinct().Order().ToArray();
            for (int first = 0; first < members.Length; first++)
                for (int second = first + 1; second < members.Length; second++)
                {
                    var (games, wins) = counts.GetValueOrDefault((members[first], members[second]));
                    counts[(members[first], members[second])] = (games + 1, wins + (match.Won == true ? 1 : 0));
                }
        }
        return counts.Select(item => new StatPair(item.Key.Item1, item.Key.Item2, item.Value.Games, item.Value.Wins))
            .OrderByDescending(pair => pair.Games >= enough).ThenByDescending(pair => (double)pair.Wins / pair.Games).ThenByDescending(pair => pair.Games).ToArray();
    }

    /// <summary>Maps in CS2 (counted per match), heroes and champions elsewhere (per member).</summary>
    private static StatPick[] Picks(IReadOnlyList<GroupMatch> matches) => matches.SelectMany(match => match.Map is { } map
            ? [(Name: map, Image: (string?)null, match.Won, User: (ulong?)null)]
            : match.Players.Where(player => player is { UserId: not null, Pick: not null }).Select(player => (Name: player.Pick!, Image: player.ImageUrl, match.Won, User: player.UserId)))
        .GroupBy(item => item.Name, StringComparer.Ordinal)
        .Select(group => new StatPick(group.Key, group.Select(item => item.Image).FirstOrDefault(image => image is not null), group.Count(),
            group.Count(item => item.Won is not null) is > 0 and var decided ? group.Count(item => item.Won == true) * 100.0 / decided : null,
            group.Where(item => item.User is not null).GroupBy(item => item.User).OrderByDescending(user => user.Count()).FirstOrDefault()?.Key))
        .OrderByDescending(pick => pick.Games).ThenBy(pick => pick.Name, StringComparer.Ordinal).Take(8).ToArray();

    private static GroupStatsCard Empty(ulong user, string? label, StatCardState state, IReadOnlyList<StatLink>? links = null, DateTimeOffset? at = null) =>
        new(user, label, state, null, null, null, null, false, 0, null, null, "", 0, [], [], 0, 0, [], 0, 0, 0, links ?? [], at);

    private static StatCardState StateOf(CachedStats? cached) => cached switch
    {
        null => StatCardState.Waiting,
        { Status: StatsStatus.NoPublicData } => StatCardState.Private,
        { Status: StatsStatus.NoAccount } => StatCardState.NoAccount,
        _ => StatCardState.Failed
    };

    private static StatPair[] BestWith(IEnumerable<StatPair> pairs, ulong user) => pairs.Where(pair => pair.First == user || pair.Second == user)
        .Select(pair => pair.First == user ? pair : new StatPair(user, pair.First, pair.Games, pair.Wins)).Take(Partners).ToArray();

    private static GroupStatsCard Card(PlayerStatsCard card, StatsGame game, GroupStats stats, IReadOnlyList<StatPair> pairs)
    {
        string? label = stats.Cards.Count(other => other.UserId == card.UserId) > 1 ? card.Label ?? card.SteamId : null;
        if (!card.Shares || card.SteamId is not { } steam)
            return Empty(card.UserId, label, card.Shares ? StatCardState.NoAccount : StatCardState.NotShared);
        var cached = card.For(game);
        var together = stats.WithGroup.GetValueOrDefault((card.UserId, game)) ?? new WinRecord(0, 0);
        var profileLink = new StatLink("Steam", $"https://steamcommunity.com/profiles/{steam}");
        if (game == StatsGame.Dota2)
        {
            long? account = GameStats.DotaAccountId(steam);
            StatLink[] links = account is null ? [profileLink]
                : [new("OpenDota", $"https://www.opendota.com/players/{account}"), new("Dotabuff", $"https://www.dotabuff.com/players/{account}"), profileLink];
            if (card.DotaProfile is not { } dota)
                return Empty(card.UserId, label, StateOf(cached), links, cached?.ShownAt);
            var medal = GameStats.DotaMedal(dota.RankTier);
            var recent = dota.Recent;
            int games = dota.Wins + dota.Losses;
            return new GroupStatsCard(card.UserId, label, StatCardState.Ready, new HomeDota(medal?.Medal, medal?.Stars ?? 0, dota.LeaderboardRank, dota.Wins, dota.Losses), null, null,
                dota.Roles.Count > 0 ? dota.Roles[0].Key : null, false, games, dota.Wins, games > 0 ? dota.Wins * 100.0 / games : null, recent?.Form ?? "", recent?.Streak ?? 0,
                recent is null ? [] : [new(StatNumber.Kda, Kda(recent.Kills, recent.Deaths, recent.Assists)), new(StatNumber.GoldPerMinute, recent.Gpm), new(StatNumber.XpPerMinute, recent.Xpm)],
                dota.TopHeroes.Take(TopPicks).Select(hero => new StatPick(hero.Name, hero.Image, hero.Games, hero.Games > 0 ? hero.Wins * 100.0 / hero.Games : null)).ToArray(),
                together.Games, together.Wins, BestWith(pairs, card.UserId), recent?.RankedGames ?? 0, recent?.PartyGames ?? 0, 0, links, cached?.ShownAt);
        }
        if (!stats.Cs2Enabled)
            return Empty(card.UserId, label, StatCardState.TurnedOff, [profileLink]);
        StatLink[] shooter = [new("Leetify", $"https://leetify.com/app/profile/{steam}"), profileLink];
        if (card.Cs2Profile is not { } cs2)
            return Empty(card.UserId, label, StateOf(cached), shooter, cached?.ShownAt);
        bool season = card.SeasonProfile is not null;
        if (season && cs2.Matches == 0)
            return Empty(card.UserId, label, StatCardState.NoMatches, shooter, cached?.ShownAt);
        return new GroupStatsCard(card.UserId, label, StatCardState.Ready, null, new HomeCs2(cs2.Level, cs2.Elo, cs2.WinRate, cs2.Recent), null, null, !season, cs2.Matches, cs2.Wins, cs2.WinRate,
            cs2.Recent ?? "", cs2.CurrentStreak is > 0 and var wins ? wins : -(cs2.Recent ?? "").TakeWhile(result => result == 'L').Count(),
            Known((StatNumber.KillDeath, cs2.KillDeath), (StatNumber.DamagePerRound, cs2.Adr), (StatNumber.Headshots, cs2.Headshots)),
            cs2.Maps.Take(TopPicks).Select(map => new StatPick(Faceit.NameOf(map.Name), null, map.Matches, map.WinRate)).ToArray(), together.Games, together.Wins, BestWith(pairs, card.UserId), 0, 0, 0,
            cs2.Nickname.Length > 0 ? [new("FACEIT", "https://www.faceit.com/en/players/" + Uri.EscapeDataString(cs2.Nickname)), .. shooter] : shooter, cached?.ShownAt, card.Before);
    }

    private static GroupStatsCard Card(LolCard card, GroupStats stats, IReadOnlyList<StatPair> pairs, string? version)
    {
        string? label = stats.LolCards.Count(other => other.UserId == card.UserId) > 1 ? card.Account?.Label ?? card.Account?.GameName : null;
        if (!card.Shares || card.Account is null)
            return Empty(card.UserId, label, card.Shares ? StatCardState.NoAccount : StatCardState.NotShared);
        if (card.Profile is not { } lol)
            return Empty(card.UserId, label, stats.RiotEnabled ? StateOf(card.Stats) : StatCardState.TurnedOff, null, card.Stats?.ShownAt);
        var solo = LolStats.Solo(lol);
        var rank = solo ?? LolStats.Flex(lol);
        var recent = LolStats.Recent(lol);
        var together = stats.LolWithGroup.GetValueOrDefault(card.UserId) ?? new WinRecord(0, 0);
        return new GroupStatsCard(card.UserId, label, StatCardState.Ready, null, null, new HomeLol(rank?.Tier, rank?.Division, rank?.Points ?? 0, rank?.Wins ?? 0, rank?.Losses ?? 0, solo is null && rank is not null),
            LolStats.Positions(lol).Select(item => item.Position).FirstOrDefault(), false, recent?.Matches ?? 0, recent?.Wins, recent is null ? null : recent.Wins * 100.0 / recent.Matches,
            recent?.Form ?? "", recent?.Streak ?? 0, recent is null ? [] : [new(StatNumber.Kda, Kda(recent.Kills, recent.Deaths, recent.Assists)), new(StatNumber.CreepsPerMinute, recent.CsPerMinute),
                new(StatNumber.Damage, lol.Matches.Where(match => !LolStats.IsRemake(match)).Average(match => match.Damage))],
            LolStats.TopChampions(lol, TopPicks).Select(item => new StatPick(item.Champion, LolStats.ChampionImage(version, item.ChampionKey), item.Games, item.Wins * 100.0 / item.Games)).ToArray(),
            together.Games, together.Wins, BestWith(pairs, card.UserId), 0, 0, LolStats.AramGames(lol.Matches), [], card.Stats?.ShownAt);
    }

    private static double Kda(double kills, double deaths, double assists) => (kills + assists) / Math.Max(1, deaths);

    private static StatValue[] Known(params (StatNumber Kind, double? Value)[] numbers) =>
        numbers.Where(item => item.Value is not null).Select(item => new StatValue(item.Kind, item.Value!.Value)).ToArray();

    private static GroupMatch FromRecap(GroupRecap recap)
    {
        bool shooter = recap.Game == StatsGame.Cs2;
        var first = recap.Players[0];
        string? map = shooter && (recap.Detail?.Map ?? first.Pick) is { } code ? Faceit.NameOf(code) : null;
        var score = (first.Score ?? "").Split('/', StringSplitOptions.TrimEntries).Select(part => int.TryParse(part, NumberStyles.None, CultureInfo.InvariantCulture, out int value) ? (int?)value : null).ToArray();
        int? ours = score.Length == 2 ? score[0] : null, theirs = score.Length == 2 ? score[1] : null;
        GroupMatchPlayer[] players;
        var members = MatchRecaps.Members(recap);
        if (recap.Detail is { } detail && members.Count > 0)
        {
            int side = detail.Players[members.Keys.Min()].Side;
            ours ??= detail.Sides.FirstOrDefault(item => item.Side == side)?.Score;
            theirs ??= detail.Sides.FirstOrDefault(item => item.Side != side)?.Score;
            players = detail.Players.Select((line, index) => new GroupMatchPlayer(members.TryGetValue(index, out ulong user) ? user : null, line.Name, line.Side == side,
                shooter ? null : line.Pick, line.Image, line.Kills, line.Deaths, line.Assists, shooter
                    ? Known((StatNumber.DamagePerRound, line.Adr), (StatNumber.Headshots, line.Headshots), (StatNumber.Mvps, line.Mvps))
                    : Known((StatNumber.NetWorth, line.NetWorth), (StatNumber.GoldPerMinute, line.GoldPerMinute), (StatNumber.LastHits, line.LastHits), (StatNumber.Denies, line.Denies),
                        (StatNumber.HeroDamage, line.HeroDamage)), 0)).OrderByDescending(line => line.Ours).ToArray();
        }
        else
            players = recap.Players.Select(line => new GroupMatchPlayer(line.UserId, null, line.Won == first.Won, shooter ? null : line.Pick, line.Image, line.Kills, line.Deaths, line.Assists,
                Known((StatNumber.Headshots, line.Headshots)), 0)).ToArray();
        return new GroupMatch(recap.MatchId, recap.Won, map, recap.Detail?.Mode, first.Kind, recap.StartedAt, recap.DurationSeconds, ours, theirs, members.Count > 0, players);
    }

    private static GroupMatch FromLol(LolTogether match, GroupStats stats, string? version)
    {
        var first = match.Players[0].Match;
        var aram = LolStats.WithChecked(LolStats.AramPlayers(stats.LolCards.Where(card => card.Shares).Select(card => card.Profile)), stats.LolAram);
        var owners = stats.LolCards.Where(card => card is { Shares: true, Account: not null }).DistinctBy(card => card.Account!.Puuid).ToDictionary(card => card.Account!.Puuid, card => card.UserId);
        var whole = match.Players.Select(item => item.Match.Players).FirstOrDefault(list => list.Count > 0);
        double minutes = Math.Max(1, match.DurationSeconds / 60.0);
        StatValue[] Numbers(int creeps, int gold, int damage) => [new(StatNumber.Creeps, creeps), new(StatNumber.CreepsPerMinute, creeps / minutes), new(StatNumber.Gold, gold), new(StatNumber.Damage, damage)];
        var players = whole is null
            ? match.Players.Select(item => new GroupMatchPlayer(item.UserId, null, item.Match.Team == first.Team, item.Match.Champion, LolStats.ChampionImage(version, item.Match.ChampionKey), item.Match.Kills,
                item.Match.Deaths, item.Match.Assists, Numbers(item.Match.Cs, item.Match.Gold, item.Match.Damage), 0))
            : whole.Select(line => new GroupMatchPlayer(owners.TryGetValue(line.Puuid, out ulong user) && match.Players.Any(item => item.UserId == user) ? user : null, line.RiotId.Length > 0 ? line.RiotId : null, line.Team == first.Team, line.Champion,
                LolStats.ChampionImage(version, line.ChampionKey), line.Kills, line.Deaths, line.Assists, Numbers(line.Cs, line.Gold, line.Damage), aram.GetValueOrDefault(line.Puuid)));
        var lines = players.OrderByDescending(line => line.Ours).ToArray();
        return new GroupMatch(match.MatchId, match.Won, null, match.QueueId.ToString(CultureInfo.InvariantCulture), LolStats.Kind(match.QueueId), match.StartedAt, match.DurationSeconds,
            whole is null ? null : lines.Where(line => line.Ours).Sum(line => line.Kills), whole is null ? null : lines.Where(line => !line.Ours).Sum(line => line.Kills), whole is not null, lines);
    }

}
