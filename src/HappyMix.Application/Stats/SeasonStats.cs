using HappyMix.Application.Abstractions.Stats;

namespace HappyMix.Application.Stats;

/// <param name="Matches">Saved matches of the people on the page.</param>
public sealed record SeasonOption(int Number, DateTimeOffset StartsAt, DateTimeOffset? EndsAt, int Matches);

/// <summary>Which FACEIT season a page shows. Everything here is of FACEIT; Valve's Premier has seasons of its own.</summary>
/// <param name="Seasons">Those with matches and the current one, newest first.</param>
/// <param name="Chosen">Null for all time.</param>
/// <param name="Reading">Older matches of the chosen season are still being read.</param>
/// <param name="ReadFrom">From when everyone's matches are here while <paramref name="Reading"/>; null when someone has none yet.</param>
public sealed record SeasonChoice(IReadOnlyList<SeasonOption> Seasons, int Current, int? Chosen, bool Reading, DateTimeOffset? ReadFrom);

/// <summary>The same player one season earlier; without matches there it isn't given.</summary>
/// <param name="Elo">Their last Elo of that season; null when it wasn't saved then.</param>
public sealed record SeasonBefore(int Season, int Games, double? WinRate, double? KillDeath, double? DamagePerRound, int? Elo);

/// <summary>What a page shows of one FACEIT season.</summary>
/// <param name="Cards">With the numbers of the season.</param>
/// <param name="Matches">Everyone's matches of the season, for lists and games together; empty for all time.</param>
internal sealed record SeasonView(SeasonChoice Choice, FaceitSeason? Season, IReadOnlyList<PlayerStatsCard> Cards, IReadOnlyList<PlayerMatch> Matches);

/// <summary>Counts a season from the saved matches, the way FACEIT counts all time: K/D and headshots are averages of matches.</summary>
public static class SeasonStats
{
    /// <summary>With fewer matches this season a page opens with all time. FACEIT hides the level until ten matches as well.</summary>
    public const int Enough = 10;
    public const string AllTime = "all";
    private const int FormGames = 10;

    /// <param name="matches">One account's matches of the season.</param>
    public static Cs2Profile Of(Cs2Profile card, IReadOnlyCollection<FaceitMatch> matches, FaceitSeason season, DateTimeOffset now)
    {
        var played = matches.OrderByDescending(match => match.FinishedAt).ThenByDescending(match => match.Round).ToArray();
        var history = card.EloHistory.Where(point => FaceitSeasons.Has(season, point.Day)).ToArray();
        // An ended season keeps the Elo it ended with, if that day was saved.
        bool current = season == FaceitSeasons.Current(now);
        int? elo = current ? card.Elo : history.Length > 0 ? history[^1].Elo : null;
        int best = 0, run = 0;
        foreach (var match in played.Reverse())
            best = Math.Max(best, run = match.Won ? run + 1 : 0);
        return card with
        {
            Elo = elo, Level = current ? card.Level : elo is { } last ? GameStats.FaceitLevel(last) : null, EloHistory = history,
            Matches = played.Length, Wins = played.Count(match => match.Won), WinRate = WinRate(played), KillDeath = played.Average(match => match.KillDeath),
            Headshots = played.Average(match => match.Headshots), Adr = Damage(played), LongestStreak = best, CurrentStreak = played.TakeWhile(match => match.Won).Count(),
            Recent = played.Length == 0 ? null : string.Concat(played.Take(FormGames).Select(match => match.Won ? 'W' : 'L')),
            Maps = played.Where(match => match.Map is not null).GroupBy(match => Faceit.IdOf(match.Map!)).Select(map => new Cs2Map(map.First().Map!, map.Count(), WinRate([.. map]))
            {
                Wins = map.Count(match => match.Won), KillDeath = map.Average(match => match.KillDeath), Headshots = map.Average(match => match.Headshots)
            }).OrderByDescending(map => map.Matches).ThenByDescending(map => map.Wins).ToArray()
        };
    }

    public static SeasonBefore? Before(Cs2Profile card, IReadOnlyCollection<FaceitMatch> matches, FaceitSeason season, DateTimeOffset now)
    {
        var then = Of(card, matches, season, now);
        return then.Matches == 0 ? null : new SeasonBefore(season.Number, then.Matches, then.WinRate, then.KillDeath, then.Adr, then.Elo);
    }

    private static double? WinRate(FaceitMatch[] matches) => matches.Length == 0 ? null : matches.Count(match => match.Won) * 100.0 / matches.Length;

    /// <summary>Damage per round over all rounds. FACEIT has it only since June 2024.</summary>
    private static double? Damage(FaceitMatch[] matches)
    {
        var known = matches.Where(match => match is { Adr: not null, Rounds: > 0 }).ToArray();
        return known.Length == 0 ? null : known.Sum(match => match.Adr!.Value * match.Rounds!.Value) / known.Sum(match => match.Rounds!.Value);
    }

    /// <summary>What to show of the asked season: its number, <see cref="AllTime"/>, or nothing for the usual choice.</summary>
    internal static async Task<SeasonView?> ViewAsync(IGameStatsStore store, IReadOnlyList<PlayerStatsCard> cards, string? asked, DateTimeOffset now)
    {
        // The matches together with the card's account: someone may show several.
        var ready = cards.Where(card => card is { SteamId: not null, Cs2Profile: not null }).ToArray();
        if (ready.Length == 0)
            return null;
        ulong[] people = [.. ready.Select(card => card.UserId).Distinct()];
        var started = FaceitSeasons.All.Where(season => season.StartsAt <= now).ToArray();
        var counts = await store.CountFaceitMatchesAsync(people, started.Select(season => (season.StartsAt, FaceitSeasons.Until(season))).ToArray());
        var current = FaceitSeasons.Current(now);
        int Count(FaceitSeason season) => Array.IndexOf(started, season) is >= 0 and var index ? counts[index] : 0;
        var chosen = asked == AllTime ? null
            : int.TryParse(asked, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out int number)
                && started.FirstOrDefault(season => season.Number == number) is { } found ? found
            : Count(current) >= Enough ? current : null;
        var options = started.Where(season => season == current || season == chosen || Count(season) > 0).Reverse()
            .Select(season => new SeasonOption(season.Number, season.StartsAt, season.EndsAt, Count(season))).ToArray();
        if (chosen is null)
            return new SeasonView(new SeasonChoice(options, current.Number, null, false, null), null, cards, []);

        var readings = (await store.ListFaceitReadingsAsync(people)).ToDictionary(reading => (reading.UserId, reading.SteamId));
        // Where someone's saved matches begin: at the very start once everything was read, or never when nothing was.
        DateTimeOffset From(PlayerStatsCard card) => readings.GetValueOrDefault((card.UserId, card.SteamId!)) switch
        {
            { Whole: true } => DateTimeOffset.MinValue,
            { OldestAt: { } oldest } => oldest,
            _ => DateTimeOffset.MaxValue
        };
        var from = ready.Max(From);
        var before = FaceitSeasons.Before(chosen);
        var saved = (await store.ListFaceitMatchesAsync(people, before?.StartsAt ?? chosen.StartsAt, FaceitSeasons.Until(chosen))).ToLookup(match => (match.UserId, match.SteamId));
        var shown = cards.Select(card =>
        {
            if (!ready.Contains(card))
                return card;
            var mine = saved[(card.UserId, card.SteamId!)].ToArray();
            return card with
            {
                SeasonProfile = Of(card.Cs2Profile!, mine.Where(match => FaceitSeasons.Has(chosen, match.FinishedAt)).ToArray(), chosen, now),
                // Half of a season is nothing to compare with.
                Before = before is not null && From(card) <= before.StartsAt
                    ? Before(card.Cs2Profile!, mine.Where(match => FaceitSeasons.Has(before, match.FinishedAt)).ToArray(), before, now) : null
            };
        }).ToArray();

        // The matches read for games together know when they began and how long they took.
        var recent = (await store.ListMatchesAsync(people, chosen.StartsAt)).Where(match => match.Game == StatsGame.Cs2 && FaceitSeasons.Has(chosen, match.StartedAt)).ToArray();
        var known = recent.Select(match => (match.UserId, match.MatchId)).ToHashSet();
        var accounts = ready.Select(card => (card.UserId, card.SteamId!)).ToHashSet();
        PlayerMatch[] matches = [.. recent, .. saved.Where(account => accounts.Contains(account.Key)).SelectMany(account => account)
            .Where(match => FaceitSeasons.Has(chosen, match.FinishedAt) && !known.Contains((match.UserId, match.MatchId))).Select(FromFaceit)];
        bool reading = from > chosen.StartsAt;
        return new SeasonView(new SeasonChoice(options, current.Number, chosen.Number, reading, reading && from < DateTimeOffset.MaxValue ? from : null), chosen, shown, matches);
    }

    /// <summary>How long it took isn't known here: 0.</summary>
    private static PlayerMatch FromFaceit(FaceitMatch match) => new(match.UserId, StatsGame.Cs2, match.Round > 1 ? $"{match.MatchId}#{match.Round}" : match.MatchId, match.FinishedAt, 0,
        match.Won, match.Map, null, match.Kills, match.Deaths, match.Assists, match.Headshots,
        match is { OurScore: { } ours, TheirScore: { } theirs } ? $"{ours} / {theirs}" : null);
}
