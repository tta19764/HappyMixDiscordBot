import { type Hero, heroes, heroOf, type Kind, type Level, type Run } from './event';
import facts from './facts.json';
import { isOpen } from './upgrades';

/** Who goes well with whom, from the runs two heroes played together. */
const pairs = facts.pairs as unknown as Record<Level, Record<string, [winRate: number, games: number]>>;

export interface Pair {
  hero: string;
  winRate: number;
  games: number;
}
export interface Candidate {
  hero: Hero;
  /** How often runs with each teammate were won, on average. Few runs count for less. */
  winRate: number;
  pairs: Pair[];
  /** What the team has nobody for, and this hero does. */
  fills: Kind | null;
}

export function pairOf(a: string, b: string, level: Level): Pair {
  const [winRate, games] = pairs[level][[a, b].sort().join(' ')] ?? [heroOf(a)[level].winRate, 0];
  return { hero: b, winRate, games };
}

/** A pair seen a few times may just be lucky, so it is pulled towards what the hero wins anyway. */
const enough = 200;
const steady = (hero: Hero, level: Level, { winRate, games }: Pair) =>
  (winRate * games + hero[level].winRate * enough) / (games + enough);

/** The heroes to take next to these teammates, the best first. Without teammates it goes by the hero alone. */
export function picksFor({ team, level, opened }: Pick<Run, 'team' | 'level' | 'opened'>, onlyOpen: boolean) {
  const have = new Set(team.map((key) => heroOf(key).kind));
  return heroes
    .filter((hero) => !team.includes(hero.key) && (!onlyOpen || isOpen(hero, { opened })))
    .map((hero): Candidate => {
      const found = team.map((key) => pairOf(hero.key, key, level));
      const winRate = found.length
        ? found.reduce((sum, pair) => sum + steady(hero, level, pair), 0) / found.length
        : hero[level].winRate;
      return {
        hero,
        winRate: Math.round(winRate * 10) / 10,
        pairs: found,
        fills: team.length > 0 && !have.has(hero.kind) ? hero.kind : null,
      };
    })
    .sort((a, b) => b.winRate - a.winRate);
}

/** Those a hero wins most often with. */
export const partnersOf = (key: string, level: Level) =>
  heroes
    .filter((hero) => hero.key !== key)
    .map((hero) => pairOf(key, hero.key, level))
    .filter(({ games }) => games >= enough)
    .sort((a, b) => b.winRate - a.winRate)
    .slice(0, 4);

export const missingIn = (team: readonly string[]) =>
  (['front', 'attack', 'spells'] satisfies Kind[]).filter((kind) => !team.some((key) => heroOf(key).kind === kind));

/** The teammate a hero gains most from, if it is worth telling. */
export function bestWith({ hero, pairs: found }: Candidate, level: Level) {
  const [best] = found
    .filter(({ games }) => games >= enough)
    .map(({ hero: key, winRate }) => ({ hero: key, more: Math.round((winRate - hero[level].winRate) * 10) / 10 }))
    .sort((a, b) => b.more - a.more);
  return best && best.more >= 2 ? best : undefined;
}
