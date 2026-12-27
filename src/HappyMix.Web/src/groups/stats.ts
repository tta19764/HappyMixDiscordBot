import type { GroupMatch, StatPair, StatPick } from '@/api/generated';

export interface Together {
  won: number;
  lost: number;
  /** The most wins in a row. */
  streak: number;
  /** How long a game takes; 0 when that isn't known. */
  seconds: number;
  members: number;
  /** Heroes and champions the members played, or the maps they played on. */
  picks: StatPick[];
  pairs: StatPair[];
}

/** Totals of the games members played together. */
export function together(matches: GroupMatch[]): Together {
  const decided = matches.filter((match) => match.won !== null);
  const won = decided.filter((match) => match.won).length;
  let streak = 0;
  let run = 0;
  for (const match of decided.toSorted((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))) {
    run = match.won ? run + 1 : 0;
    streak = Math.max(streak, run);
  }
  const average = (of: (match: GroupMatch) => number, among = matches) =>
    among.length === 0 ? 0 : among.reduce((sum, match) => sum + of(match), 0) / among.length;

  const pairs = new Map<string, StatPair>();
  const picks = new Map<string, { imageUrl: string | null; games: number; wins: number; by: string[] }>();
  const count = (name: string, imageUrl: string | null, win: boolean, by?: string) => {
    const pick = picks.get(name) ?? { imageUrl, games: 0, wins: 0, by: [] };
    picks.set(name, { ...pick, games: pick.games + 1, wins: pick.wins + Number(win), by: by ? [...pick.by, by] : [] });
  };
  for (const match of decided) {
    const ours = match.players.filter((player) => player.userId && player.ours);
    if (match.map) count(match.map, null, match.won === true);
    else
      for (const { pick, imageUrl, userId } of ours) if (pick) count(pick, imageUrl, match.won === true, userId ?? '');
    const ids = [...new Set(ours.map((player) => player.userId ?? ''))].toSorted();
    for (const [index, first] of ids.entries())
      for (const second of ids.slice(index + 1)) {
        const key = `${first}-${second}`;
        const pair = pairs.get(key) ?? { first, second, games: 0, wins: 0 };
        pairs.set(key, { ...pair, games: pair.games + 1, wins: pair.wins + Number(match.won === true) });
      }
  }
  const most = (ids: string[]) => {
    // The phone's engine has no Map.groupBy.
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    return [...counts].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  return {
    won,
    lost: decided.length - won,
    streak,
    // Matches of older seasons come without their length.
    seconds: average(
      (match) => match.seconds,
      matches.filter((match) => match.seconds > 0),
    ),
    members: average((match) => new Set(match.players.flatMap((player) => player.userId ?? [])).size),
    picks: [...picks]
      .map(([name, { imageUrl, games, wins, by }]) => ({
        name,
        imageUrl,
        games,
        winRate: (wins / games) * 100,
        mostBy: most(by),
      }))
      .toSorted((a, b) => b.games - a.games || (b.winRate ?? 0) - (a.winRate ?? 0)),
    pairs: [...pairs.values()].toSorted((a, b) => b.games - a.games || b.wins - a.wins),
  };
}
