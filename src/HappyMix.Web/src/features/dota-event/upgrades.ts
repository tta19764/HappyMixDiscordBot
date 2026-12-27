import { type Build, type Hero, heroes, type Level, type Name, type Run, type Words } from './event';
import facts from './facts.json';
import words from './words.json';

/** What Cogs buy for good: points for upgrades, and heroes. */
export interface Step {
  type: string;
  cost: number;
  value: number;
}
export interface Way {
  key: string;
  name: Name;
  steps: Step[];
}

export const waysOf = facts.paths as Way[];
export const wayWords = words.paths as Record<string, Words>;
export const cogTips = words.cogTips as Words[];
export const upgradeNames = facts.upgradeNames as Record<string, Name>;
const upgradeWords = words.upgrades as Record<string, Words>;

/** What a step gives, in our words: "+25 gold at the start". */
export const stepWords = ({ type, value }: Step, language: keyof Words) =>
  (upgradeWords[type]?.[language] ?? '').replace('{n}', String(value));

/** How many points the open steps took. */
export const spentOn = (points: readonly number[]) =>
  waysOf.flatMap(({ steps }, way) => steps.slice(0, points[way] ?? 0)).reduce((sum, { cost }) => sum + cost, 0);

export interface Next {
  way: number;
  /** The place of the step in its way. */
  step: number;
  points: number;
  /** How many players of the hero have it, in percent. */
  share: number;
}

/** The steps to open next: each time the one most players of the hero have, of those that can be opened. */
export function stepsNext(build: Build, points: readonly number[], count: number) {
  const open = waysOf.map((_, way) => points[way] ?? 0);
  const found: Next[] = [];
  while (found.length < count) {
    const [best] = waysOf
      .flatMap(({ steps }, way): Next[] => {
        const step = open[way] ?? 0;
        const cost = steps[step]?.cost;
        return cost === undefined ? [] : [{ way, step, points: cost, share: build.points[way]?.[step] ?? 0 }];
      })
      .sort((a, b) => b.share - a.share);
    if (!best) break;
    open[best.way] = best.step + 1;
    found.push(best);
  }
  return found;
}

export const isOpen = ({ cogs, key }: Hero, { opened }: Pick<Run, 'opened'>) => cogs === 0 || opened.includes(key);
/** The heroes that cost Cogs, the ones that win most first. */
export const forCogs = (level: Level) =>
  heroes.filter(({ cogs }) => cogs > 0).sort((a, b) => b[level].winRate - a[level].winRate);
