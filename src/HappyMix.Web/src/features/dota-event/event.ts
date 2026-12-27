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

/** What an item, a souvenir or an upgrade can add. The numbers ending in Pct, and magic, spell and the like, are percents. */
export type Stat =
  | 'str'
  | 'agi'
  | 'int'
  | 'all'
  /** The hero's own attribute. */
  | 'main'
  /** The attribute the owner of the item chose. */
  | 'chosen'
  | 'health'
  | 'mana'
  | 'damage'
  | 'armor'
  | 'haste'
  | 'hastePct'
  | 'speed'
  | 'speedPct'
  | 'magic'
  | 'spell'
  | 'cooldown'
  | 'lifesteal'
  | 'spellLifesteal'
  | 'castRange'
  | 'range'
  | 'evasion';
export type Gives = Partial<Record<Stat, number>>;

export interface Item {
  name: Name;
  cost: number;
  picture: string | null;
  /** Only this event sells it. */
  event?: boolean;
  parts: { key: string; name: Name; cost: number }[];
  /** What it adds to a hero who carries it. */
  gives: Gives;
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

export interface Build {
  games: number;
  winRate: number;
  items: { item: string; share: number; stage: number }[];
  first: { item: string; share: number }[];
  swaps: { trouble: Trouble; item: string }[];
  /** For every way to spend points: how many players took each of its steps, in percent. */
  points: number[][];
}

export type Grows = 'damage' | 'heal' | 'cooldown' | 'area' | 'time' | 'speed' | 'power';

/** A hero at the first level; an attribute also has what each level adds. */
export interface Stats {
  main: 'str' | 'agi' | 'int' | 'all';
  str: [number, number];
  agi: [number, number];
  int: [number, number];
  health: number;
  mana: number;
  armor: number;
  magic: number;
  damage: number;
  haste: number;
  rate: number;
  range: number;
  melee: boolean;
  speed: number;
}

export interface Hero {
  key: string;
  name: string;
  kind: Kind;
  cogs: number;
  story: boolean;
  games: number;
  winRate: number;
  stats: Stats;
  /** The skills in the order most winners learn them. */
  skills: string[];
  augments: { skill: string; what: Grows; share: number }[];
  /** The souvenirs players could take first, the best ones first. */
  souvenirs: { key: string; share: number; winRate: number }[];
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
  adds?: Gives;
  /** What it adds each time: after a fight, or for a captain. */
  grows?: Gives;
}

export const stages = facts.stages as Stage[];
export const heroes = facts.heroes as Hero[];
export const items = facts.items as unknown as Record<string, Item>;
export const souvenirs = facts.souvenirs as Souvenir[];
export const abilities = facts.abilities as Record<string, { name: Name; picture: string | null }>;
export const people = facts.people as {
  key: string;
  name: Name;
  choices: { name: Name; share: number; winRate: number }[];
}[];
export const { rules, winRate, runs, read } = facts;
export const levels = facts.levels as Record<Level, Name>;
export const difficulties = facts.difficulties as { name: Name; runs: number; winRate: number }[];
export const { name: eventName, mode, lead, basics, rewards } = words;
export const difficultyWords: Words[] = words.difficulties;
export const arenaWords = words.arenas as Record<string, { comes: Words; todo: Words }>;
export const reasons = words.items as Record<string, Words>;
export const peopleWords = words.people as Record<string, Words>;

export const say = (name: Name, language: keyof Words) => (typeof name === 'string' ? name : name[language]);
/** Players write a name in the language of their game, so every language is looked through. */
const has = (name: Name | undefined, asked: string) =>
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

export interface Step {
  key: string;
  share: number;
  stage: number;
  /** The item's whole price. */
  cost: number;
  /** What is left to pay when the earlier items of the build go into it. */
  pay: number;
  from: string[];
}

/** The build in its order. An item made of an earlier one costs only the rest. */
export function stepsOf(build: Build): Step[] {
  const owned: string[] = [];
  return build.items.map(({ item: key, share, stage }) => {
    const { cost, parts } = item(key);
    const needed = parts.map((part) => part.key);
    const from: string[] = [];
    let saved = 0;
    for (const have of [...owned]) {
      // Kaya and Sange goes into Trident, which is made of the same two.
      const pieces = needed.includes(have) ? [have] : item(have).parts.map((part) => part.key);
      if (pieces.length === 0 || !pieces.every((piece) => needed.includes(piece))) continue;
      for (const piece of pieces) needed.splice(needed.indexOf(piece), 1);
      owned.splice(owned.indexOf(have), 1);
      from.push(have);
      saved += Math.min(item(have).cost, cost);
    }
    owned.push(key);
    return { key, share, stage, cost, pay: cost - saved, from };
  });
}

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

export const totalOf = (steps: Step[]) => steps.reduce((sum, { pay }) => sum + pay, 0);
export const leftOf = (steps: Step[], bought: readonly string[]) =>
  totalOf(steps.filter(({ key }) => !bought.includes(key)));

/** Which item of the build a first purchase goes into. */
export const goesInto = (key: string, build: Build) =>
  build.items.find((step) => item(step.item).parts.some((part) => part.key === key))?.item;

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

const partKeys = ['about', 'team', 'cogs', 'builds', 'souvenirs', 'stages', 'mine'] as const;
export type Part = (typeof partKeys)[number];
export const parts: { key: Part; label: TextKey; icon: IconName }[] = [
  { key: 'about', label: 'De_About', icon: 'help' },
  { key: 'team', label: 'De_Team', icon: 'groups' },
  { key: 'cogs', label: 'De_CogsPart', icon: 'settings' },
  { key: 'builds', label: 'De_Builds', icon: 'backpack' },
  { key: 'souvenirs', label: 'De_SouvenirsPart', icon: 'ticket' },
  { key: 'stages', label: 'De_Stages', icon: 'map' },
  { key: 'mine', label: 'De_Mine', icon: 'stats' },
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
  /** How many times a souvenir has grown. */
  grown: Record<string, number>;
  heroLevel: number;
  /** How many steps of each way are open, in the order of the game. */
  points: number[];
  /** The heroes opened with Cogs. The free ones are always there. */
  opened: string[];
}

export const mostTeammates = 3;
export const topLevel = 30;
export const mostGrown = 50;
/** The ways to spend points and how many steps each has. */
export const ways = facts.paths.length;
export const wayLength = 8;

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
  grown: {},
  heroLevel: 1,
  points: Array(ways).fill(0),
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

export const withSouvenir = (run: Run, key: string): Run => ({ ...run, souvenirs: toggled(run.souvenirs, key) });
export const withOpened = (run: Run, key: string): Run => ({ ...run, opened: toggled(run.opened, key) });
export const withTeammate = (run: Run, key: string): Run =>
  run.team.length < mostTeammates || run.team.includes(key) ? { ...run, team: toggled(run.team, key) } : run;

/** A new run keeps the hero, the level, the upgrades and the opened heroes: those last. */
export const newRun = (run: Run): Run => ({
  ...run,
  stage: 0,
  done: [],
  bought: {},
  arenas: {},
  team: [],
  souvenirs: [],
  grown: {},
  heroLevel: 1,
});
export const isStarted = ({ done, bought, souvenirs: own }: Run) =>
  done.length > 0 || own.length > 0 || Object.values(bought).some((list) => list.length > 0);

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
  const own = strings(found.souvenirs).filter((one) => souvenirs.some(({ key }) => key === one));
  return {
    part: partKeys.find((key) => key === found.part) ?? 'about',
    stage: isStage(found.stage) ? found.stage : 0,
    done: Array.isArray(found.done) ? [...new Set(found.done.filter(isStage))] : [],
    hero: isHero(found.hero as string) ? (found.hero as string) : firstRun.hero,
    level: found.level === 'high' ? 'high' : 'low',
    bought: Object.fromEntries(
      heroes.flatMap(({ key }) => {
        const list = strings(found.bought?.[key]).filter((one) => items[one]);
        return list.length > 0 ? [[key, list]] : [];
      }),
    ),
    arenas: Object.fromEntries(
      stages.flatMap(({ arenas }, index) => {
        const chosen = found.arenas?.[index];
        return arenas.some(({ key }) => key === chosen) ? [[String(index), chosen as string]] : [];
      }),
    ),
    team: strings(found.team).filter(isHero).slice(0, mostTeammates),
    souvenirs: own,
    grown: Object.fromEntries(
      own.flatMap((key) => {
        const times = whole(found.grown?.[key], 0, mostGrown);
        return times > 0 ? [[key, times]] : [];
      }),
    ),
    heroLevel: whole(found.heroLevel, 1, topLevel),
    points: firstRun.points.map((_, index) => whole(found.points?.[index], 0, wayLength)),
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
