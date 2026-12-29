import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';
import facts from './facts.json';
import words from './words.json';

/** The guide of the Dota 2 event, for the site and the app. facts.json holds what the game says, words.json what we say. */
export type Words = Record<'en' | 'uk' | 'ru', string>;
/** A name of the game: one string where every language keeps the English one. */
export type Name = string | Words;
export type Kind = 'attack' | 'spells' | 'front';
export type Level = 'low' | 'high';
export type Trouble = 'armor' | 'hits' | 'magic' | 'cooldown' | 'team' | 'escape';
type StageKind = 'fight' | 'boss' | 'show' | 'final';

export type Gives = keyof typeof words.gives;

export interface Item {
  name: Name;
  cost: number;
  picture: string | null;
  /** Only this event sells it. */
  event?: boolean;
  /** Only one pair of boots counts. */
  boots?: boolean;
  /** What it is built of; a part may come twice. What they do not cover is the price of the recipe. */
  parts: string[];
  /** The numbers it adds. */
  gives: Partial<Record<Gives, number>>;
  /** The heroes the game's shop has it for. */
  to?: string[];
  /** The heroes whose winners had it most often, in percent. */
  by: [hero: string, share: number][];
}

export interface Arena {
  key: string;
  name: Name;
  seconds?: number;
  enemies?: { name: Name; health: number }[];
  boss?: { name: Name; health: number; armor: number; magic: number };
}

export interface Stage {
  name: Name;
  kind: StageKind;
  /** What every player can earn here. */
  gold: number;
  /** The dearest item of the shop after it. */
  shop: number;
  reroll: number;
  arenas: Arena[];
}

/** Filled in by advice.ts when chosen souvenirs change how many winners have a thing. */
export interface Changed {
  /** How many have it without them, in percent. */
  usual?: number;
  /** The souvenirs that make it clearly more frequent. */
  by?: string[];
  /** Several souvenirs change it, so the share is reckoned and not counted. */
  mixed?: boolean;
}

/** An item, how many of the winners had it, in percent, and by which stage. */
export interface BuildItem extends Changed {
  item: string;
  share: number;
  stage: number;
}

export interface Build {
  games: number;
  winRate: number;
  /** The six items most winners had. */
  items: BuildItem[];
  /** What souvenirs can bring instead. */
  more: BuildItem[];
  first: { item: string; share: number }[];
  /** Everything that helps in a trouble, the best known first. */
  swaps: { trouble: Trouble; items: string[] }[];
  /** The augments most winners had, the most frequent first, and those that souvenirs can bring. */
  augments: Augment[];
  /** By souvenir: what winners who had it had more or less often, in percent. */
  with: Record<string, { items?: Record<string, number>; augments?: Record<string, number> }>;
  /** For every way to spend points: how many players took each of its steps, in percent. Null: nobody counted. */
  points: (number | null)[][];
}

/** One of the upgrades that points open. */
export interface Step {
  type: string;
  cost: number;
  value: number;
}
/** A way to spend points: each step needs the one before. */
export interface Way {
  key: string;
  name: Name;
  steps: Step[];
}

export type Grows =
  'damage' | 'heal' | 'cooldown' | 'area' | 'time' | 'speed' | 'power' | 'often' | 'amount' | 'defense';

export interface Augment extends Changed {
  /** What it improves: a skill of the hero, or a souvenir. */
  skill: string;
  souvenir?: boolean;
  what: Grows;
  share: number;
  /** The items that hold it most often. */
  into: string[];
}
export interface FirstSouvenir {
  key: string;
  share: number;
  winRate: number;
}

export interface Hero {
  key: string;
  name: string;
  kind: Kind;
  cogs: number;
  story: boolean;
  games: number;
  winRate: number;
  /** The skills in the order most winners learn them. */
  skills: string[];
  /** The souvenirs players could take first, the best ones first. */
  souvenirs: FirstSouvenir[];
  low: Build;
  high: Build;
}

export interface Souvenir {
  key: string;
  name: Name;
  text: Words;
  file: string;
  /** The only hero who gets it, or null when several do. */
  hero: string | null;
  games: number;
  /** How much more often runs with it were won than the same hero's other runs; null when too few had it. */
  more: number | null;
  by: { hero: string; more: number }[];
  /** The augments that improve it, and how many of its owners have them. */
  augments: Pick<Augment, 'what' | 'share' | 'into'>[];
}

export const stages = facts.stages as Stage[];
export const heroes = facts.heroes as unknown as Hero[];
export const items = facts.items as unknown as Record<string, Item>;
export const souvenirs = facts.souvenirs as Souvenir[];
export function souvenirOf(key: string): Souvenir {
  const found = souvenirs.find((one) => one.key === key);
  if (!found) throw new Error(`No souvenir ${key}`);
  return found;
}
export const abilities = facts.abilities as Record<string, { name: Name; picture: string | null }>;
export const people = facts.people as {
  key: string;
  name: Name;
  choices: { name: Name; share: number; winRate: number }[];
}[];
export const waysOf = facts.paths as Way[];
export const { rules, runs, read } = facts;
export const levels = facts.levels as Record<Level, Name>;
export const difficulties = facts.difficulties as { name: Name; runs: number; winRate: number }[];
export const { name: eventName, mode, lead, basics, rewards } = words;
export const difficultyWords: Words[] = words.difficulties;
export const arenaWords = words.arenas as Record<string, { comes: Words; todo: Words }>;
export const reasons = words.items as Record<string, Words>;
export const peopleWords = words.people as Record<string, Words>;

export const say = (name: Name, language: keyof Words) => (typeof name === 'string' ? name : name[language]);
/** Players write a name in the language of their game, so every language is looked through. */
export const has = (name: Name | undefined, asked: string) =>
  name !== undefined &&
  (typeof name === 'string' ? [name] : Object.values(name)).some((one) => one.toLowerCase().includes(asked));

const pictures = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
export const emblem = `${pictures}/midwaymadness/dark_carnival_emblem_act2.png`;
export const heroPicture = (key: string) => `${pictures}/heroes/${key}.png`;
export const abilityPicture = (key: string) =>
  abilities[key]?.picture ? `${pictures}/abilities/${abilities[key].picture}.png` : null;
export const souvenirPicture = ({ file }: Souvenir) => facts.souvenirPictures + file;
/** Null when the game's site has no picture of it. */
export const itemPicture = (key: string) =>
  items[key]?.picture ? `${pictures}/items/${items[key].picture}.png` : null;

export const eventSources = [
  { name: 'dota2.com', url: 'https://www.dota2.com/cosmicchaos' },
  { name: 'madonchik123/dc-build-brain', url: 'https://github.com/madonchik123/dc-build-brain' },
  { name: 'GameTracking-Dota2', url: 'https://github.com/SteamDatabase/GameTracking-Dota2' },
  { name: 'muk-as/DOTA2_CLIENT', url: 'https://github.com/muk-as/DOTA2_CLIENT' },
  { name: 'highestop/dota2-midway-of-madness', url: 'https://github.com/highestop/dota2-midway-of-madness' },
];

export const kinds: Record<Kind, TextKey> = {
  attack: 'De_KindAttack',
  spells: 'De_KindSpells',
  front: 'De_KindFront',
};
export const troubles: Record<Trouble, TextKey> = {
  armor: 'De_NeedArmor',
  hits: 'De_NeedHits',
  magic: 'De_NeedMagic',
  cooldown: 'De_NeedCooldown',
  team: 'De_NeedTeam',
  escape: 'De_NeedEscape',
};
export const grows: Record<Grows, TextKey> = {
  damage: 'De_GrowsDamage',
  heal: 'De_GrowsHeal',
  cooldown: 'De_GrowsCooldown',
  area: 'De_GrowsArea',
  time: 'De_GrowsTime',
  speed: 'De_GrowsSpeed',
  power: 'De_GrowsPower',
  often: 'De_GrowsOften',
  amount: 'De_GrowsAmount',
  defense: 'De_GrowsDefense',
};
export const stageKinds: Record<StageKind, TextKey> = {
  fight: 'De_Fight',
  boss: 'De_Boss',
  show: 'De_Show',
  final: 'De_Final',
};

/** "3-1" of "Stage 3-1"; the others have no number, so they get a short word of their own. */
export const stageMark = ({ name }: Stage) => say(name, 'en').match(/\d-\d/)?.[0] ?? null;

/** What every player can earn up to a stage, that stage included. */
export const goldBy = (stage: number) => stages.slice(0, stage + 1).reduce((sum, { gold }) => sum + gold, 0);
export const goldOfRun = goldBy(stages.length - 1);

export function item(key: string): Item {
  const found = items[key];
  if (!found) throw new Error(`No item ${key}`);
  return found;
}

export function heroOf(key: string): Hero {
  const found = heroes.find((hero) => hero.key === key);
  if (!found) throw new Error(`No hero ${key}`);
  return found;
}

export interface HeroFilter {
  search: string;
  kind: Kind | 'all';
  free: boolean;
}

export const firstFilter: HeroFilter = { search: '', kind: 'all', free: false };

/** Looks in the names of heroes and of what they buy. */
export function heroesFor({ search, kind, free }: HeroFilter, level: Level) {
  const asked = search.trim().toLowerCase();
  return heroes.filter(
    (hero) =>
      (kind === 'all' || hero.kind === kind) &&
      (!free || hero.cogs === 0) &&
      (!asked || has(hero.name, asked) || hero[level].items.some((step) => has(item(step.item).name, asked))),
  );
}

export interface SouvenirFilter {
  search: string;
  /** All, those several heroes share, or the key of one hero. */
  whose: string;
  good: boolean;
}

export const anySouvenir: SouvenirFilter = { search: '', whose: 'all', good: false };

/** Which souvenirs a hero can get. Only the best known runs tell it for the shared ones. */
export const isFor = (one: Souvenir, hero: string) =>
  one.hero === hero || heroOf(hero).souvenirs.some(({ key }) => key === one.key);

/** The ones that help most first; for a hero, by the runs of that hero. */
export function souvenirsFor({ search, whose, good }: SouvenirFilter) {
  const asked = search.trim().toLowerCase();
  const hero = heroes.find(({ key }) => key === whose);
  const place = (one: Souvenir) =>
    hero ? (hero.souvenirs.find(({ key }) => key === one.key)?.winRate ?? 0) : (one.more ?? Number.NEGATIVE_INFINITY);
  return souvenirs
    .filter(
      (one) =>
        (whose === 'all' || (hero ? isFor(one, hero.key) : one.hero === null)) &&
        (!good || (one.more ?? 0) >= 2) &&
        (!asked || has(one.name, asked) || has(one.text, asked)),
    )
    .sort((a, b) => place(b) - place(a));
}

const partKeys = ['about', 'team', 'mine', 'items', 'souvenirs', 'stages'] as const;
export type Part = (typeof partKeys)[number];
/** Parts that went into another one; a run kept in one of them opens there. */
const moved: Record<string, Part> = { cogs: 'mine', builds: 'mine' };
export const parts: { key: Part; label: TextKey; icon: IconName }[] = [
  { key: 'about', label: 'De_About', icon: 'help' },
  { key: 'team', label: 'De_Team', icon: 'groups' },
  { key: 'mine', label: 'De_Mine', icon: 'backpack' },
  { key: 'items', label: 'De_MyItems', icon: 'shield' },
  { key: 'souvenirs', label: 'De_SouvenirsPart', icon: 'ticket' },
  { key: 'stages', label: 'De_Stages', icon: 'map' },
];

/** What somebody has done in the run they play now, and what they bought for good. */
export interface Run {
  part: Part;
  stage: number;
  /** The places of the stages that are behind. */
  done: number[];
  hero: string;
  level: Level;
  /** By hero, because one may try another. */
  bought: Record<string, string[]>;
  /** The arena that came, by the place of its stage. */
  arenas: Record<string, string>;
  /** What the teammates play, three at most. */
  team: string[];
  souvenirs: string[];
  /** By hero: how many skills of the order are learned, and the augments that are there. */
  learned: Record<string, number>;
  augments: Record<string, string[]>;
  /** All the points for upgrades, spent or not: the game gives them back at any time. */
  points: number;
  /** The heroes opened with Cogs. The free ones are always there. */
  opened: string[];
}

export const mostTeammates = 3;
/** What so many steps of each way cost together, in points. */
export const spentOn = (steps: readonly number[]) =>
  waysOf.flatMap((way, index) => way.steps.slice(0, steps[index] ?? 0)).reduce((sum, { cost }) => sum + cost, 0);
/** What everything costs. */
export const allPoints = spentOn(waysOf.map(({ steps }) => steps.length));

export const firstRun: Run = {
  part: 'about',
  stage: 0,
  done: [],
  hero: 'legion_commander',
  level: 'low',
  bought: {},
  arenas: {},
  team: [],
  souvenirs: [],
  learned: {},
  augments: {},
  points: 0,
  opened: [],
};

const toggled = <Value>(list: readonly Value[], value: Value) =>
  list.includes(value) ? list.filter((one) => one !== value) : [...list, value];

/** Marks a stage, and goes on to the next one that is not done. */
export function withDone(run: Run, stage: number): Run {
  const done = toggled(run.done, stage);
  if (!done.includes(stage)) return { ...run, done };
  const next = stages.findIndex((_, index) => index > stage && !done.includes(index));
  return { ...run, done, stage: next < 0 ? stage : next };
}

export const withBought = (run: Run, key: string): Run => ({
  ...run,
  bought: { ...run.bought, [run.hero]: toggled(run.bought[run.hero] ?? [], key) },
});

export const augmentKey = ({ skill, what }: Pick<Augment, 'skill' | 'what'>) => `${skill}.${what}`;
/** The augments of the hero's skills on both levels of difficulty. */
export const skillAugments = ({ low, high }: Hero) => [
  ...new Map([...high.augments, ...low.augments].map((one) => [augmentKey(one), one])).values(),
];
export const ownAugments = ({ key, augments }: Souvenir): Augment[] =>
  augments.map((one) => ({ ...one, skill: key, souvenir: true }));

export const withAugment = (run: Run, key: string): Run => ({
  ...run,
  augments: { ...run.augments, [run.hero]: toggled(run.augments[run.hero] ?? [], key) },
});
/** Learns a skill with all before it; the last one learned is forgotten. */
export const withLearned = (run: Run, count: number): Run => ({
  ...run,
  learned: { ...run.learned, [run.hero]: count === run.learned[run.hero] ? count - 1 : count },
});
export const withPoints = (run: Run, points: number): Run => ({
  ...run,
  points: Math.min(allPoints, Math.max(0, points)),
});

export const withSouvenir = (run: Run, key: string): Run => ({ ...run, souvenirs: toggled(run.souvenirs, key) });
export const withOpened = (run: Run, key: string): Run => ({ ...run, opened: toggled(run.opened, key) });
export const withTeammate = (run: Run, key: string): Run =>
  run.team.length < mostTeammates || run.team.includes(key) ? { ...run, team: toggled(run.team, key) } : run;

/** A new run keeps the hero, the level, the points and the opened heroes: those last. */
export const newRun = (run: Run): Run => ({
  ...run,
  stage: 0,
  done: [],
  bought: {},
  arenas: {},
  team: [],
  souvenirs: [],
  learned: {},
  augments: {},
});
export const isStarted = ({ done, bought, souvenirs: own, learned, augments }: Run) =>
  done.length > 0 ||
  own.length > 0 ||
  Object.values(learned).some((count) => count > 0) ||
  [bought, augments].some((lists) => Object.values(lists).some((list) => list.length > 0));

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((one) => typeof one === 'string') : []);

/** What was kept, without anything that another event or a hand left there. */
export function readRun(kept: string | null): Run {
  let found: Partial<Run>;
  try {
    found = JSON.parse(kept ?? '') ?? {};
  } catch {
    return firstRun;
  }
  const isStage = (value: unknown): value is number => Number.isInteger(value) && stages[value as number] !== undefined;
  const isHero = (one: string) => heroes.some(({ key }) => key === one);
  const whole = (value: unknown, least: number, most: number) =>
    Number.isInteger(value) ? Math.min(most, Math.max(least, value as number)) : least;
  /** The steps were marked one by one before; what they cost is how many points there are. */
  const pointsOf = (value: unknown) =>
    Array.isArray(value)
      ? spentOn(waysOf.map(({ steps }, index) => whole(value[index], 0, steps.length)))
      : whole(value, 0, allPoints);
  /** Lists by hero, each only with what is known. */
  const listsOf = (lists: Record<string, string[]> | undefined, known: (hero: Hero, one: string) => boolean) =>
    Object.fromEntries(
      heroes.flatMap((hero) => {
        const list = strings(lists?.[hero.key]).filter((one) => known(hero, one));
        return list.length > 0 ? [[hero.key, list]] : [];
      }),
    );
  const ofSouvenirs = new Set(souvenirs.flatMap(ownAugments).map(augmentKey));
  return {
    part: partKeys.find((key) => key === found.part) ?? moved[found.part ?? ''] ?? 'about',
    stage: isStage(found.stage) ? found.stage : 0,
    done: Array.isArray(found.done) ? [...new Set(found.done.filter(isStage))] : [],
    hero: isHero(found.hero as string) ? (found.hero as string) : firstRun.hero,
    level: found.level === 'high' ? 'high' : 'low',
    bought: listsOf(found.bought, (_, one) => items[one] !== undefined),
    arenas: Object.fromEntries(
      stages.flatMap(({ arenas }, index) => {
        const chosen = found.arenas?.[index];
        return arenas.some(({ key }) => key === chosen) ? [[String(index), chosen as string]] : [];
      }),
    ),
    team: strings(found.team).filter(isHero).slice(0, mostTeammates),
    souvenirs: strings(found.souvenirs).filter((one) => souvenirs.some(({ key }) => key === one)),
    learned: Object.fromEntries(
      heroes.flatMap(({ key, skills }) => {
        const count = whole(found.learned?.[key], 0, skills.length);
        return count > 0 ? [[key, count]] : [];
      }),
    ),
    augments: listsOf(
      found.augments,
      (hero, one) => ofSouvenirs.has(one) || skillAugments(hero).some((known) => augmentKey(known) === one),
    ),
    points: pointsOf(found.points),
    opened: strings(found.opened).filter(isHero),
  };
}

/** Where the site and the app keep it. The next event gets another name, so it starts empty. */
export const runKept = 'happymix.cosmic-chaos';

/** The arenas whose name, enemy or boss has these letters. */
export function findArenas(search: string) {
  const asked = search.trim().toLowerCase();
  if (!asked) return [];
  return stages.flatMap(({ arenas, name: stageName }, stage) =>
    arenas
      .filter(({ name, boss, enemies }) =>
        [stageName, name, boss?.name, ...(enemies ?? []).map((enemy) => enemy.name)].some((one) => has(one, asked)),
      )
      .map((arena) => ({ stage, arena })),
  );
}
