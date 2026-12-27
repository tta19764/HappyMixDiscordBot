import type { TextKey } from '@/lib/textKey';
import facts from './facts.json';
import words from './words.json';

/** The guide of the Dota 2 event, for the site and the app. facts.json holds what the game says, words.json what we say. */
export type Words = Record<'en' | 'uk' | 'ru', string>;
export type Kind = 'attack' | 'spells' | 'front';
export type Level = 'low' | 'high';
export type Trouble = 'armor' | 'hits' | 'magic' | 'cooldown' | 'team' | 'escape';
type StageKind = 'fight' | 'boss' | 'show' | 'final';

export interface Item {
  name: string;
  cost: number;
  picture: string | null;
  /** Only this event sells it. */
  event?: boolean;
  parts: { key: string; name: string; cost: number }[];
}

export interface Arena {
  key: string;
  name: string;
  seconds?: number;
  enemies?: { name: string; health: number }[];
  boss?: { name: string; health: number; armor: number; magic: number };
}

export interface Stage {
  name: string;
  kind: StageKind;
  /** What every player can earn here. */
  gold: number;
  /** The dearest item of the shop after it. */
  shop: number;
  reroll: number;
  arenas: Arena[];
}

interface Build {
  games: number;
  winRate: number;
  items: { item: string; share: number; stage: number }[];
  first: { item: string; share: number }[];
  swaps: { trouble: Trouble; item: string }[];
}

export interface Hero {
  key: string;
  name: string;
  kind: Kind;
  cogs: number;
  story: boolean;
  games: number;
  winRate: number;
  low: Build;
  high: Build;
  souvenirs: { name: string; winRate: number }[];
  partners: { hero: string; winRate: number }[];
}

export const stages = facts.stages as Stage[];
export const heroes = facts.heroes as Hero[];
export const items = facts.items as unknown as Record<string, Item>;
export const { rules, difficulties, levels, winRate, runs, read } = facts;
export const { name: eventName, mode, lead, basics, rewards } = words;
export const difficultyWords: Words[] = words.difficulties;
export const arenaWords = words.arenas as Record<string, { comes: Words; todo: Words }>;
export const reasons = words.items as Record<string, Words>;

const pictures = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
export const emblem = `${pictures}/midwaymadness/dark_carnival_emblem_act2.png`;
export const heroPicture = (key: string) => `${pictures}/heroes/${key}.png`;
/** Null when the game's site has no picture of it. */
export const itemPicture = (key: string) =>
  items[key]?.picture ? `${pictures}/items/${items[key].picture}.png` : null;

export const eventSources = [
  { name: 'dota2.com', url: 'https://www.dota2.com/cosmicchaos' },
  { name: 'madonchik123/dc-build-brain', url: 'https://github.com/madonchik123/dc-build-brain' },
  { name: 'GameTracking-Dota2', url: 'https://github.com/SteamDatabase/GameTracking-Dota2' },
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
export const stageKinds: Record<StageKind, TextKey> = {
  fight: 'De_Fight',
  boss: 'De_Boss',
  show: 'De_Show',
  final: 'De_Final',
};

/** "3-1" of "Stage 3-1"; the others have no number, so they get a short word of their own. */
export const stageMark = ({ name }: Stage) => name.match(/\d-\d/)?.[0] ?? null;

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
      (!asked ||
        hero.name.toLowerCase().includes(asked) ||
        hero[level].items.some((step) => item(step.item).name.toLowerCase().includes(asked))),
  );
}

export type Part = 'about' | 'stages' | 'builds';

/** What somebody has done in the run they play now. */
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
}

export const firstRun: Run = {
  part: 'about',
  stage: 0,
  done: [],
  hero: 'legion_commander',
  level: 'low',
  bought: {},
  arenas: {},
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

/** A new run keeps the hero, the level and what is open. */
export const newRun = (run: Run): Run => ({ ...run, stage: 0, done: [], bought: {}, arenas: {} });
export const isStarted = ({ done, bought }: Run) =>
  done.length > 0 || Object.values(bought).some((list) => list.length > 0);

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
  return {
    part: found.part === 'stages' || found.part === 'builds' ? found.part : 'about',
    stage: isStage(found.stage) ? found.stage : 0,
    done: Array.isArray(found.done) ? [...new Set(found.done.filter(isStage))] : [],
    hero: heroes.some(({ key }) => key === found.hero) ? (found.hero as string) : firstRun.hero,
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
        [stageName, name, boss?.name, ...(enemies ?? []).map((enemy) => enemy.name)].some((one) =>
          one?.toLowerCase().includes(asked),
        ),
      )
      .map((arena) => ({ stage, arena })),
  );
}
