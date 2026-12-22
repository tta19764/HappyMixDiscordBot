import type { EsportsSeries, SeriesBets } from '@/api/generated';

/** Series by the day they are on, in the server's time zone; those without a time come last. */
export function byDay(series: EsportsSeries[], dateOf: (at: string) => string) {
  const days = new Map<string, EsportsSeries[]>();
  for (const item of series) {
    const day = item.start ? dateOf(item.start) : '';
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days].sort(([one], [other]) => (one || '9').localeCompare(other || '9'));
}

/** What a bet would bring back if the team won, with the bet itself counted in. */
export function wouldPay(bets: SeriesBets, teamId: number, amount: number) {
  // A bookmaker's coefficient has two decimals; whole numbers keep 100 × 1.15 from becoming 114.
  if (bets.left !== null)
    return Math.floor(
      (amount * Math.round((bets.teams.find((team) => team.teamId === teamId)?.pays ?? 0) * 100)) / 100,
    );
  const all = bets.teams.reduce((sum, team) => sum + team.staked, 0) + amount;
  const backed = (bets.teams.find((team) => team.teamId === teamId)?.staked ?? 0) + amount;
  return backed === 0 ? 0 : Math.floor((amount * all) / backed);
}

export interface MapRecord {
  name: string;
  won: number;
  lost: number;
}

/** A team's finished series: wins, maps and each map it played, the most played first. */
export function record(series: EsportsSeries[], teamId: number) {
  const played = series.filter((item) => item.state === 'finished' && item.winnerId !== null);
  const maps = new Map<string, MapRecord>();
  let mapsWon = 0;
  let mapsLost = 0;
  for (const item of played)
    for (const map of item.maps) {
      if (map.winnerId === null) continue;
      const won = map.winnerId === teamId;
      if (won) mapsWon++;
      else mapsLost++;
      if (!map.name) continue;
      const entry = maps.get(map.name) ?? { name: map.name, won: 0, lost: 0 };
      maps.set(map.name, { ...entry, won: entry.won + Number(won), lost: entry.lost + Number(!won) });
    }
  return {
    won: played.filter((item) => item.winnerId === teamId).length,
    lost: played.filter((item) => item.winnerId !== teamId).length,
    mapsWon,
    mapsLost,
    maps: [...maps.values()].sort(
      (one, other) => other.won + other.lost - one.won - one.lost || one.name.localeCompare(other.name),
    ),
  };
}

export const share = (won: number, lost: number) => (won + lost === 0 ? 0 : (won / (won + lost)) * 100);
