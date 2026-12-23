using System.Globalization;
using System.Text.Json;
using HappyMix.Application.Abstractions;
using HappyMix.Application.Abstractions.Activity;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.Messaging;
using HappyMix.Application.Abstractions.Stats;
using HappyMix.Application.Guilds;
using HappyMix.Application.Players;
using HappyMix.Application.Stats;
using HappyMix.Domain.Abstractions;

namespace HappyMix.Application.Activity;

/// <summary>The leaderboard categories, in the order the page shows them. The names are also the weekly titles' kinds.</summary>
public enum LeaderboardKind { Voice, Messages, Games, DotaWinrate }

/// <summary>
/// One place on a leaderboard. <see cref="Score"/> is seconds with the mic on, messages, seconds in games or a Dota 2 winrate
/// in percent; <see cref="Matches"/> counts the matches behind a winrate; <see cref="Detail"/> is the most played game.
/// </summary>
public sealed record LeaderboardEntry(ulong UserId, double Score, int Matches = 0, string? Detail = null);

/// <summary>A category's ranking for the current week and for all time, best first.</summary>
public sealed record LeaderboardBoard(LeaderboardKind Kind, IReadOnlyList<LeaderboardEntry> Week, IReadOnlyList<LeaderboardEntry> AllTime)
{
    public LeaderboardEntry? Leader(bool week) => (week ? Week : AllTime) is { Count: > 0 } list ? list[0] : null;
}

/// <summary>The week (Monday to Sunday in the server's zone), every category, and the server's most played games.</summary>
public sealed record Leaderboard(DateOnly WeekStart, DateTimeOffset WeekStartsAt, string TimeZone, IReadOnlyList<LeaderboardBoard> Boards)
{
    public IReadOnlyList<ServerGame> TopGamesWeek { get; init; } = [];
    public IReadOnlyList<ServerGame> TopGamesAllTime { get; init; } = [];

    /// <summary>How many matches and games count here, and when the titles are given.</summary>
    public ServerRules Rules { get; init; } = new(0);

    /// <summary>Whether only the server's regulars are ranked.</summary>
    public bool RegularsOnly { get; init; }

    /// <summary>Small game pictures by <see cref="HappyMix.Application.Live.GameArtwork.Key"/>.</summary>
    public IReadOnlyDictionary<string, string> Pictures { get; init; } = new Dictionary<string, string>();

    public string? Picture(string game) => Pictures.GetValueOrDefault(HappyMix.Application.Live.GameArtwork.Key(game));

    public LeaderboardBoard Board(LeaderboardKind kind) => Boards.First(board => board.Kind == kind);

    /// <summary>The categories a member leads for all time.</summary>
    public IEnumerable<LeaderboardKind> AllTimeLeads(ulong userId) => Boards.Where(board => board.Leader(false)?.UserId == userId).Select(board => board.Kind);
}

/// <summary>
/// The leaderboard of <paramref name="Members"/>: the server's members without bots and temporary members (the dashboard
/// passes them). Winrates only count members who share their game stats.
/// </summary>
public sealed record GetLeaderboardQuery(ulong GuildId, IReadOnlyCollection<ulong> Members, string DefaultTimeZone) : IQuery<Leaderboard>;

/// <summary>
/// On Sunday from the server's title hour (23:00 unless changed) in its zone, the week's leader of each category gets that week's title (once),
/// with coins where the server has them on.
/// Returns the titles given now.
/// </summary>
public sealed record AwardWeeklyTitlesCommand(ulong GuildId, IReadOnlyCollection<ulong> Members, string DefaultTimeZone) : ICommand<IReadOnlyList<MemberTitle>>;

/// <summary>The winning values saved with weekly titles.</summary>
public static class LeaderboardTitles
{
    /// <summary>Seconds, messages, or the percent of a winrate ("60/20" is 60% of 20 matches).</summary>
    public static double Score(string value) => double.TryParse(value.Split('/')[0], NumberStyles.Float, CultureInfo.InvariantCulture, out double score) ? score : 0;
}

/// <summary>A server's weekly titles; only one member's when <paramref name="UserId"/> is set.</summary>
public sealed record GetMemberTitlesQuery(ulong GuildId, ulong? UserId) : IQuery<IReadOnlyList<MemberTitle>>;

internal sealed class LeaderboardHandlers(IActivityStore activity, ILeaderboardStore store, IGameStatsStore stats, IGuildSettingsStore settings, IClock clock,
    IEnumerable<HappyMix.Application.Abstractions.Live.IPlayTimelineStore> timeline, IEnumerable<HappyMix.Application.Live.GameArtwork>? artwork = null,
    IEnumerable<IMembershipStore>? membership = null, IServerRulesStore? serverRules = null, ICoinStore? coins = null)
    : IQueryHandler<GetLeaderboardQuery, Leaderboard>, ICommandHandler<AwardWeeklyTitlesCommand, IReadOnlyList<MemberTitle>>,
      IQueryHandler<GetMemberTitlesQuery, IReadOnlyList<MemberTitle>>
{
    public async Task<Result<Leaderboard>> Handle(GetLeaderboardQuery query, CancellationToken cancellationToken) =>
        Result.Success(await BuildAsync(query.GuildId, query.Members, query.DefaultTimeZone, cancellationToken));

    public async Task<Result<IReadOnlyList<MemberTitle>>> Handle(AwardWeeklyTitlesCommand command, CancellationToken cancellationToken)
    {
        var zone = await ZoneAsync(command.GuildId, command.DefaultTimeZone, cancellationToken);
        var local = TimeZoneInfo.ConvertTime(clock.UtcNow, zone);
        if (local.DayOfWeek != DayOfWeek.Sunday || local.Hour < (await RulesAsync(command.GuildId, cancellationToken)).TitleHour)
            return Result.Success<IReadOnlyList<MemberTitle>>([]);
        var board = await BuildAsync(command.GuildId, command.Members, command.DefaultTimeZone, cancellationToken);
        var pay = coins is null ? null : await coins.GetSettingsAsync(command.GuildId, cancellationToken);
        var given = new List<MemberTitle>();
        foreach (var category in board.Boards)
            if (category.Leader(true) is { Score: > 0 } leader)
            {
                var title = new MemberTitle(command.GuildId, leader.UserId, category.Kind.ToString(), board.WeekStart, Value(category.Kind, leader), clock.UtcNow,
                    pay is { Enabled: true } ? pay.WeeklyTitle : 0);
                if (await store.AwardAsync(title, cancellationToken))
                    given.Add(title);
            }
        return Result.Success<IReadOnlyList<MemberTitle>>(given);
    }

    public async Task<Result<IReadOnlyList<MemberTitle>>> Handle(GetMemberTitlesQuery query, CancellationToken cancellationToken) =>
        Result.Success(await store.TitlesAsync(query.GuildId, query.UserId, cancellationToken));

    /// <summary>The winning value as stored with a title: seconds, messages, or "winrate/matches".</summary>
    internal static string Value(LeaderboardKind kind, LeaderboardEntry entry) => kind == LeaderboardKind.DotaWinrate
        ? string.Create(CultureInfo.InvariantCulture, $"{entry.Score:0}/{entry.Matches}")
        : ((long)entry.Score).ToString(CultureInfo.InvariantCulture);

    private async Task<ServerRules> RulesAsync(ulong guildId, CancellationToken cancellationToken) =>
        serverRules is null ? new ServerRules(guildId) : await serverRules.GetAsync(guildId, cancellationToken);

    private async Task<Leaderboard> BuildAsync(ulong guildId, IReadOnlyCollection<ulong> members, string defaultZone, CancellationToken cancellationToken)
    {
        var zone = await ZoneAsync(guildId, defaultZone, cancellationToken);
        var local = TimeZoneInfo.ConvertTime(clock.UtcNow, zone);
        var weekStart = WeeklyDigests.WeekStart(local.DateTime);
        var weekStartsAt = LocalTimes.StartOfDay(weekStart, zone);
        var people = members.ToHashSet();
        var rules = await RulesAsync(guildId, cancellationToken);
        // A server can keep the leaderboard (and its titles) to its regulars.
        bool regularsOnly = false;
        if (membership?.FirstOrDefault() is { } regulars && (await regulars.GetSettingsAsync(guildId, cancellationToken)).LeaderboardRegularsOnly)
        {
            regularsOnly = true;
            people.IntersectWith((await regulars.ListRegularsAsync(guildId, cancellationToken)).Select(mark => mark.UserId));
        }

        var voiceWeek = await activity.MembersAsync(guildId, weekStartsAt, cancellationToken);
        var voiceAll = await activity.MembersAsync(guildId, null, cancellationToken);
        LeaderboardEntry[] Voice(IEnumerable<ActivityTotal> totals) => Rank(totals.Where(total => people.Contains(total.Id))
            .Select(total => new LeaderboardEntry(total.Id, Math.Max(0, total.VoiceSeconds - total.MutedSeconds))));
        LeaderboardEntry[] Messages(IEnumerable<ActivityTotal> totals) => Rank(totals.Where(total => people.Contains(total.Id))
            .Select(total => new LeaderboardEntry(total.Id, total.Messages)));

        // The game being played now counts at once, not only when it ends.
        var playingNow = timeline.FirstOrDefault() is { } live ? await live.ListNowAsync(people) : [];
        var now = clock.UtcNow;
        IEnumerable<GameTime> WithNow(IReadOnlyList<GameTime> saved, DateTimeOffset from)
        {
            var totals = saved.ToDictionary(time => time.UserId);
            foreach (var playing in playingNow)
            {
                long seconds = (long)(now - (playing.Started > from ? playing.Started : from)).TotalSeconds;
                if (seconds <= 0)
                    continue;
                totals[playing.UserId] = totals.TryGetValue(playing.UserId, out var time)
                    ? time with { Seconds = time.Seconds + seconds }
                    : new GameTime(playing.UserId, seconds, playing.Game);
            }
            return totals.Values;
        }
        IReadOnlyList<ServerGame> TopWithNow(IReadOnlyList<ServerGame> saved, DateTimeOffset from)
        {
            var games = saved.ToDictionary(game => GameKeys.Normalize(game.Game));
            foreach (var playing in playingNow)
            {
                long seconds = (long)(now - (playing.Started > from ? playing.Started : from)).TotalSeconds;
                if (seconds <= 0)
                    continue;
                string key = GameKeys.Normalize(playing.Game);
                games[key] = games.TryGetValue(key, out var game)
                    ? game with { Seconds = game.Seconds + seconds, PlayerIds = game.PlayerIds.Append(playing.UserId).Distinct().ToArray() }
                    : new ServerGame(playing.Game, seconds, [playing.UserId]);
            }
            return games.Values.OrderByDescending(game => game.Seconds).Take(rules.TopGames).ToArray();
        }
        var topWeek = TopWithNow(await store.ServerGamesAsync(people, weekStart, rules.TopGames * 2, cancellationToken), weekStartsAt);
        var topAll = TopWithNow(await store.ServerGamesAsync(people, null, rules.TopGames * 2, cancellationToken), DateTimeOffset.MinValue);
        var gamesWeek = WithNow(await store.GameTimeAsync(people, weekStart, cancellationToken), weekStartsAt);
        var gamesAll = WithNow(await store.GameTimeAsync(people, null, cancellationToken), DateTimeOffset.MinValue);
        static LeaderboardEntry[] Games(IEnumerable<GameTime> times) =>
            Rank(times.Select(time => new LeaderboardEntry(time.UserId, time.Seconds, Detail: time.TopGame)));

        var sharing = await stats.ListSharingAsync(people);
        var matches = sharing.Count == 0 ? [] : await stats.ListMatchesAsync(sharing, weekStartsAt);
        var dotaWeek = matches.Where(match => match.Game == StatsGame.Dota2 && match.StartedAt >= weekStartsAt)
            .GroupBy(match => match.UserId).Where(member => member.Count() >= rules.WeekMatches)
            .Select(member => new LeaderboardEntry(member.Key, 100.0 * member.Count(match => match.Won) / member.Count(), member.Count()));
        var dotaAll = new List<LeaderboardEntry>();
        foreach (var card in sharing.Count == 0 ? [] : await stats.ListCachedAsync(sharing))
            if (card is { Game: StatsGame.Dota2, Payload: { } payload } && Read(payload) is { } profile
                && profile.Wins + profile.Losses >= rules.AllTimeMatches)
                dotaAll.Add(new LeaderboardEntry(card.UserId, 100.0 * profile.Wins / (profile.Wins + profile.Losses), profile.Wins + profile.Losses));

        return new Leaderboard(weekStart, weekStartsAt, zone.Id,
        [
            new(LeaderboardKind.Voice, Voice(voiceWeek), Voice(voiceAll)),
            new(LeaderboardKind.Messages, Messages(voiceWeek), Messages(voiceAll)),
            new(LeaderboardKind.Games, Games(gamesWeek), Games(gamesAll)),
            new(LeaderboardKind.DotaWinrate, Rank(dotaWeek), Rank(dotaAll.DistinctBy(entry => entry.UserId)))
        ])
        {
            Rules = rules, TopGamesWeek = topWeek, TopGamesAllTime = topAll, RegularsOnly = regularsOnly,
            Pictures = artwork?.FirstOrDefault() is { } art
                ? await art.PicturesAsync(topWeek.Concat(topAll).Select(game => game.Game), cancellationToken)
                : new Dictionary<string, string>()
        };
    }

    /// <summary>Best first; a tie goes to more matches, then stays in member order. Nothing scored is left out.</summary>
    private static LeaderboardEntry[] Rank(IEnumerable<LeaderboardEntry> entries) =>
        entries.Where(entry => entry.Score > 0).OrderByDescending(entry => entry.Score).ThenByDescending(entry => entry.Matches).ToArray();

    private static DotaProfile? Read(string payload)
    {
        try { return JsonSerializer.Deserialize<DotaProfile>(payload, GameStats.Json); }
        catch (JsonException) { return null; }
    }

    private async Task<TimeZoneInfo> ZoneAsync(ulong guildId, string defaultZone, CancellationToken cancellationToken)
    {
        var saved = await settings.GetAsync(guildId, cancellationToken);
        return (saved?.TimeZoneId is { } id ? LocalTimes.FindZone(id) : null) ?? LocalTimes.FindZone(defaultZone) ?? TimeZoneInfo.Utc;
    }
}
