using System.Numerics;
using HappyMix.Application.Abstractions.Stats;

namespace HappyMix.Application.Stats;

/// <param name="Size">2 to 5 heroes.</param>
/// <param name="Roles">Positions 1 to 5 that the combo has to fill; the other heroes take any.</param>
/// <param name="Heroes">Heroes that have to be in it.</param>
/// <param name="Losing">Also combos that win less than half of their games.</param>
/// <param name="Games">How many games every pair needs together; null asks for as many as still leave a list.</param>
public sealed record ComboFilter(int Size, IReadOnlyCollection<int> Roles, IReadOnlyCollection<int> Heroes, MetaRank Rank = MetaRank.All, ComboSort Sort = ComboSort.Strength,
    bool Losing = false, int? Games = null);

/// <param name="Position">Where the hero plays in this combo, 1 to 5.</param>
public sealed record ComboHero(PairHero Hero, int Position);

/// <param name="WinRate">In percent: of the games together for two heroes, an estimate from their pairs for more.</param>
/// <param name="Synergy">How many percent points more they win than the heroes would apart; careful with few games.</param>
/// <param name="Games">Games together; for more than two heroes, those of the pair that played the least.</param>
/// <param name="Pair">The two heroes' own numbers, with their lane.</param>
public sealed record HeroCombo(IReadOnlyList<ComboHero> Heroes, double WinRate, double Synergy, int Games, HeroPair? Pair);

/// <summary>
/// Finds strong combos. A pair is measured; few games have the same three or more heroes, so those are estimated: each
/// hero's own win rate plus what every pair among them adds.
/// </summary>
public static class HeroCombos
{
    public const int Shown = 50;
    /// <summary>Two heroes with fewer games together aren't called a combo.</summary>
    public const int LeastGames = 100;
    /// <summary>Two heroes with fewer lanes together have no lane numbers.</summary>
    public const int LeastLanes = 200;
    /// <summary>How many games are asked for, most first. Over 1,000 games luck moves a win rate by 3 points at most, over 200 by 7.</summary>
    private static readonly int[] Steps = [1000, 500, 250, LeastGames];
    /// <summary>A shorter list asks for fewer games.</summary>
    private const int Enough = 10;
    /// <summary>A hero fits a position with at least this share of their games.</summary>
    private const double LeastShare = 0.1;
    /// <summary>
    /// Games as heroes apart that every pair is given before its own count. Pairs differ from their heroes by about 1.5
    /// percent points, which is how much luck moves a win rate over this many games.
    /// </summary>
    private const double Doubt = 1000;
    /// <summary>The most promising combos of each size that the next hero is added to.</summary>
    private const int Kept = 3000;

    /// <summary>The combos, and how many games every pair in them has at least.</summary>
    public static (IReadOnlyList<HeroCombo> Combos, int Games) Find(HeroPairs source, ComboFilter filter)
    {
        if (filter.Games is { } wanted)
            return (Find(source, filter, Math.Max(wanted, LeastGames)), Math.Max(wanted, LeastGames));
        // Few games are played on some ranks, and with some heroes.
        foreach (int games in Steps)
            if (Find(source, filter, games) is var found && (found.Length >= Enough || games == LeastGames))
                return (found, games);
        return ([], LeastGames);
    }

    private static HeroCombo[] Find(HeroPairs source, ComboFilter filter, int leastGames)
    {
        var heroes = source.Heroes.ToArray();
        int count = heroes.Length;
        var places = heroes.Select((hero, index) => (hero.HeroId, index)).ToDictionary(item => item.HeroId, item => item.index);
        if (filter.Size is < 2 or > 5 || filter.Roles.Count > filter.Size || filter.Heroes.Count > filter.Size || filter.Heroes.Any(hero => !places.ContainsKey(hero)))
            return [];

        var pairs = new HeroPair?[count, count];
        var games = new double[count];
        var wins = new double[count];
        foreach (var pair in source.Pairs)
        {
            if (!places.TryGetValue(pair.One, out int one) || !places.TryGetValue(pair.Other, out int other))
                continue;
            pairs[one, other] = pairs[other, one] = pair;
            games[one] += pair.Games;
            games[other] += pair.Games;
            wins[one] += pair.Wins;
            wins[other] += pair.Wins;
        }
        var alone = Enumerable.Range(0, count).Select(hero => LogOdds((wins[hero] + Doubt / 2) / (games[hero] + Doubt))).ToArray();
        var added = new double[count, count];
        for (int one = 0; one < count; one++)
            for (int other = 0; other < count; other++)
                if (pairs[one, other] is { } pair)
                {
                    double apart = alone[one] + alone[other];
                    added[one, other] = LogOdds((pair.Wins + Doubt * Chance(apart)) / (pair.Games + Doubt)) - apart;
                }

        var fits = heroes.Select(hero => Positions(hero.Roles)).ToArray();
        int wanted = filter.Roles.Aggregate(0, (mask, role) => mask | 1 << (role - 1));
        var start = new Draft([], 0, 0, 1);
        foreach (int hero in filter.Heroes.Distinct().Select(id => places[id]))
        {
            if (Add(start, hero) is not { } next)
                return [];
            start = next;
        }

        var drafts = new List<Draft> { start };
        for (int size = start.Heroes.Length; size < filter.Size; size++)
        {
            var seen = new HashSet<ulong>();
            var grown = new List<Draft>();
            foreach (var draft in drafts)
                for (int hero = 0; hero < count; hero++)
                    if (!draft.Heroes.Contains(hero) && seen.Add(Key(draft.Heroes, hero)) && Add(draft, hero) is { } next)
                        grown.Add(next);
            // The first hero alone says little, so every one goes on.
            drafts = size == 0 || size + 1 == filter.Size ? grown : grown.OrderByDescending(Order).Take(Kept).ToList();
        }

        IEnumerable<HeroCombo> found = drafts.OrderByDescending(Order).ThenBy(draft => Key(draft.Heroes, null)).Select(Finished);
        if (filter.Sort == ComboSort.Lane)
            found = found.Where(combo => combo.Pair is { } pair && pair.Lanes >= LeastLanes);
        // As the page rounds it, so that 50.0% is never missing.
        if (!filter.Losing)
            found = found.Where(combo => Math.Round(combo.WinRate, 1) >= 50);
        return Different(found, filter).Take(Shown).ToArray();

        Draft? Add(Draft draft, int hero)
        {
            double extra = draft.Together;
            foreach (int other in draft.Heroes)
            {
                if (pairs[hero, other] is not { } pair || pair.Games < leastGames)
                    return null;
                extra += added[hero, other];
            }
            uint reach = 0;
            for (int taken = 0; taken < 32; taken++)
                if ((draft.Reach & 1u << taken) != 0)
                    for (int position = 0; position < 5; position++)
                        if ((fits[hero] & 1 << position) != 0 && (taken & 1 << position) == 0)
                            reach |= 1u << (taken | 1 << position);
            int left = filter.Size - draft.Heroes.Length - 1;
            for (int taken = 0; taken < 32; taken++)
                if ((reach & 1u << taken) != 0 && BitOperations.PopCount((uint)(wanted & ~taken)) > left)
                    reach &= ~(1u << taken);
            return reach == 0 ? null : new Draft([.. draft.Heroes, hero], draft.Apart + alone[hero], extra, reach);
        }

        double Order(Draft draft) => filter.Sort switch
        {
            ComboSort.Synergy => draft.Together,
            ComboSort.Lane when draft.Heroes is [var one, var other] => LaneScore(pairs[one, other]!),
            ComboSort.WinRate when draft.Heroes is [var one, var other] => pairs[one, other]! is var pair ? (double)pair.Wins / pair.Games : 0,
            ComboSort.Games => Least(draft),
            _ => draft.Apart + draft.Together
        };

        int Least(Draft draft)
        {
            int least = int.MaxValue;
            for (int first = 0; first < draft.Heroes.Length; first++)
                for (int second = first + 1; second < draft.Heroes.Length; second++)
                    least = Math.Min(least, pairs[draft.Heroes[first], draft.Heroes[second]]!.Games);
            return least;
        }

        HeroCombo Finished(Draft draft)
        {
            var own = draft.Heroes is [var one, var other] ? pairs[one, other] : null;
            double estimate = Chance(draft.Apart + draft.Together);
            return new HeroCombo(Placed(draft).OrderBy(hero => hero.Position).ToArray(), own is null ? estimate * 100 : own.Wins * 100.0 / own.Games,
                (estimate - Chance(draft.Apart)) * 100, Least(draft), own);
        }

        // Every hero gets the position they play the most, as far as the others and the wanted positions allow.
        IEnumerable<ComboHero> Placed(Draft draft)
        {
            int[] best = [];
            double most = double.NegativeInfinity;
            void Try(int index, int taken, double share, int[] chosen)
            {
                if (index == draft.Heroes.Length)
                {
                    if ((wanted & ~taken) == 0 && share > most)
                        (best, most) = ([.. chosen], share);
                    return;
                }
                int hero = draft.Heroes[index];
                for (int position = 0; position < 5; position++)
                    if ((fits[hero] & 1 << position) != 0 && (taken & 1 << position) == 0)
                    {
                        chosen[index] = position;
                        Try(index + 1, taken | 1 << position, share + Math.Log((heroes[hero].Roles[position] + 1.0) / (heroes[hero].Roles.Sum() + 5.0)), chosen);
                    }
            }

            Try(0, 0, 0, new int[draft.Heroes.Length]);
            return draft.Heroes.Select((hero, index) => new ComboHero(heroes[hero], best[index] + 1));
        }
    }

    /// <summary>Leaves out big combos that change only one hero of a stronger one, so the list isn't one combo many times.</summary>
    private static IEnumerable<HeroCombo> Different(IEnumerable<HeroCombo> combos, ComboFilter filter)
    {
        int free = filter.Size - filter.Heroes.Distinct().Count();
        if (free < 3)
            return combos;
        var listed = new List<HashSet<int>>();
        return combos.Where(combo =>
        {
            var ids = combo.Heroes.Select(hero => hero.Hero.HeroId).ToHashSet();
            if (listed.Any(other => other.Count(ids.Contains) >= filter.Size - 1))
                return false;
            listed.Add(ids);
            return true;
        });
    }

    /// <summary>Lanes won more often than lost, drawn towards even when there are few.</summary>
    private static double LaneScore(HeroPair pair) => (pair.LaneWins - pair.LaneLosses) / (pair.Lanes + 200.0);

    /// <summary>The positions a hero is played at, as bits; every one when nothing is known.</summary>
    private static int Positions(IReadOnlyList<int> roles)
    {
        double all = roles.Sum();
        int mask = 0;
        for (int position = 0; position < roles.Count; position++)
            if (all == 0 || roles[position] / all >= LeastShare)
                mask |= 1 << position;
        return mask;
    }

    private static ulong Key(int[] heroes, int? added)
    {
        int[] all = added is { } hero ? [.. heroes, hero] : [.. heroes];
        Array.Sort(all);
        return all.Aggregate(0UL, (key, item) => key << 10 | (uint)(item + 1));
    }

    private static double LogOdds(double chance) => Math.Log(chance / (1 - chance));
    private static double Chance(double logOdds) => 1 / (1 + Math.Exp(-logOdds));

    /// <param name="Apart">Log odds of winning from each hero's own win rate.</param>
    /// <param name="Together">What their pairs add to it.</param>
    /// <param name="Reach">Which sets of positions the heroes can take, one bit for each of the 32 sets.</param>
    private sealed record Draft(int[] Heroes, double Apart, double Together, uint Reach);
}
