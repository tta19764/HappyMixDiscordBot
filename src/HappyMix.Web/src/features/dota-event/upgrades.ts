import { type Build, type Hero, heroes, type Level, type Name, type Run, rules, type Words } from './event';
import facts from './facts.json';
import words from './words.json';

/** Cogs and what they buy for good: points for upgrades, and heroes. */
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

const [firstPrice = 0, dearer = 0] = rules.point;
export const allPoints = waysOf.flatMap(({ steps }) => steps).reduce((sum, { cost }) => sum + cost, 0);
/** The Cogs so many points cost together. Every next one is dearer. */
export const cogsFor = (points: number) => points * firstPrice + (dearer * points * (points - 1)) / 2;
/** How many points so many Cogs buy. */
export function pointsFor(cogs: number) {
  let points = 0;
  while (points < allPoints && cogsFor(points + 1) <= cogs) points++;
  return points;
}

export const openSteps = (points: readonly number[]) =>
  waysOf.flatMap(({ steps }, way) => steps.slice(0, points[way] ?? 0));
export const spentOn = (points: readonly number[]) => openSteps(points).reduce((sum, { cost }) => sum + cost, 0);

export interface Next {
  way: number;
  /** The place of the step in its way. */
  step: number;
  cost: number;
  /** How many players of the hero have it, in percent. */
  share: number;
}

/** The step most players of the hero took of those that can be opened now and cost no more than what is left. */
export function nextStep(build: Build, points: readonly number[], left = Number.POSITIVE_INFINITY): Next | undefined {
  let best: Next | undefined;
  waysOf.forEach(({ steps }, way) => {
    const step = points[way] ?? 0;
    const cost = steps[step]?.cost;
    if (cost === undefined || cost > left) return;
    const share = build.points[way]?.[step] ?? 0;
    if (!best || share > best.share) best = { way, step, cost, share };
  });
  return best;
}

/** Spends points the way most players of the hero do. */
export function planFor(build: Build, budget: number) {
  const points = waysOf.map(() => 0);
  let left = budget;
  for (let next = nextStep(build, points, left); next; next = nextStep(build, points, left)) {
    points[next.way] = next.step + 1;
    left -= next.cost;
  }
  return points;
}

export const isOpen = ({ cogs, key }: Hero, { opened }: Pick<Run, 'opened'>) => cogs === 0 || opened.includes(key);
/** The heroes that cost Cogs, the ones that win most first. */
export const forCogs = (level: Level) =>
  heroes.filter(({ cogs }) => cogs > 0).sort((a, b) => b[level].winRate - a[level].winRate);
