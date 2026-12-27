import {
  allPoints,
  type Build,
  type Hero,
  heroes,
  type Level,
  type Run,
  type Step,
  spentOn,
  type Words,
  waysOf,
} from './event';
import words from './words.json';

/** What Cogs buy for good: points for upgrades, and heroes. */
export const cogTips = words.cogTips as Words[];
const upgradeWords = words.upgrades as Record<string, Words>;

/** What steps give together, in our words: "+75 gold at the start". The same ones are added up. */
export function givenBy(steps: readonly Step[], language: keyof Words) {
  const sums = new Map<string, { value: number; times: number }>();
  for (const { type, value } of steps) {
    const sum = sums.get(type) ?? { value: 0, times: 0 };
    sums.set(type, { value: sum.value + value, times: sum.times + 1 });
  }
  return [...sums].map(([type, { value, times }]) => {
    const text = upgradeWords[type]?.[language] ?? '';
    return text.includes('{n}') || times === 1 ? text.replace('{n}', String(value)) : `${text} ×${times}`;
  });
}

/** How many steps of each way to take, in the order of the game. */
export type Layout = number[];

/**
 * The best layout for every number of points: the one that shares the most points with the layouts of the hero's
 * players. A step counts as its price times how many of them have it. The steps nobody counted come last, but still
 * before points that stay unspent.
 */
export function layoutsFor({ points: shares }: Pick<Build, 'points'>): Layout[] {
  let best = Array.from({ length: allPoints + 1 }, () => ({ worth: 0, layout: [] as Layout }));
  waysOf.forEach(({ steps }, way) => {
    // What the first steps of this way cost and are worth together: none of them, one, two...
    const starts = [{ cost: 0, worth: 0 }];
    steps.forEach(({ cost }, step) => {
      const share = shares[way]?.[step] ?? null;
      const before = starts[step] ?? { cost: 0, worth: 0 };
      // Whole numbers, so equal layouts stay equal; one that 0% have is still better than an unknown one.
      const worth = cost * (share === null ? 1 : share * 10 + 2);
      starts.push({ cost: before.cost + cost, worth: before.worth + worth });
    });
    best = best.map((_, points) => {
      let found = { worth: -1, layout: [] as Layout };
      starts.forEach(({ cost, worth }, count) => {
        const rest = best[points - cost];
        if (rest && rest.worth + worth > found.worth)
          found = { worth: rest.worth + worth, layout: [...rest.layout, count] };
      });
      return found;
    });
  });
  return best.map(({ layout }) => layout);
}

export interface More {
  /** How many more points it takes. */
  points: number;
  steps: Step[];
}

export interface Advice {
  layout: Layout;
  /** Points that nothing can be bought for. */
  left: number;
  /** The nearest number of points that adds something and takes nothing away; null when everything is there. */
  next: More | null;
  /** Whether it has steps that nobody counted. */
  guessed: boolean;
}

export function adviceFor(build: Pick<Build, 'points'>, points: number): Advice {
  const layouts = layoutsFor(build);
  const layout = layouts[points] ?? [];
  const spent = spentOn(layout);
  const place = layouts.findIndex(
    (one, index) => index > points && spentOn(one) > spent && one.every((count, way) => count >= (layout[way] ?? 0)),
  );
  return {
    layout,
    left: points - spent,
    next:
      place < 0
        ? null
        : {
            points: place - points,
            steps: waysOf.flatMap(({ steps }, way) => steps.slice(layout[way], layouts[place]?.[way])),
          },
    guessed: layout.some((count, way) => count > 0 && build.points[way]?.[count - 1] === null),
  };
}

export const isOpen = ({ cogs, key }: Hero, { opened }: Pick<Run, 'opened'>) => cogs === 0 || opened.includes(key);
/** The heroes that cost Cogs, the ones that win most first. */
export const forCogs = (level: Level) =>
  heroes.filter(({ cogs }) => cogs > 0).sort((a, b) => b[level].winRate - a[level].winRate);
