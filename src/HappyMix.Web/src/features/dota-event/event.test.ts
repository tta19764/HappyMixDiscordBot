import { expect, test } from 'vitest';
import { shapes } from '@/components/icons';
import { featureGames, tabsFor } from '../games';
import {
  anySouvenir,
  arenaWords,
  basics,
  difficulties,
  difficultyWords,
  findArenas,
  firstFilter,
  firstRun,
  goesInto,
  goldBy,
  goldOfRun,
  heroes,
  heroesFor,
  heroOf,
  isStarted,
  items,
  leftOf,
  type Name,
  newRun,
  people,
  peopleWords,
  readRun,
  reasons,
  say,
  souvenirs,
  souvenirsFor,
  stages,
  stepsOf,
  totalOf,
  type Words,
  withBought,
  withDone,
  withOpened,
  withSouvenir,
  withTeammate,
} from './event';
import { bestWith, missingIn, pairOf, partnersOf, picksFor } from './picks';
import { carried, stoppedBy, sumsOf } from './sums';
import {
  allPoints,
  cogsFor,
  forCogs,
  nextStep,
  planFor,
  pointsFor,
  spentOn,
  stepWords,
  upgradeNames,
  waysOf,
  wayWords,
} from './upgrades';
import { daysLeft, type EventDates, eventState } from './when';
import words from './words.json';

const dates: EventDates = { starts: '2026-12-03', ends: null, checked: '2026-12-27' };
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
const hero = heroOf;
const en = (name: Name) => say(name, 'en');

test('an event without a last day is doubted after a while and then goes away', () => {
  expect(eventState(at('2026-12-01'), dates)).toBe('soon');
  expect(eventState(at('2026-12-27'), dates)).toBe('running');
  expect(eventState(at('2027-02-20'), dates)).toBe('unsure');
  expect(eventState(at('2027-06-01'), dates)).toBe('gone');
  expect(daysLeft(at('2026-12-27'), dates)).toBeNull();
});

test('an event with a last day is over after it, and its tab goes two weeks later', () => {
  const ending = { ...dates, ends: '2027-01-10' };
  expect(eventState(at('2027-01-10'), ending)).toBe('running');
  expect(daysLeft(at('2027-01-10'), ending)).toBe(1);
  expect(daysLeft(at('2027-01-01'), ending)).toBe(10);
  expect(eventState(at('2027-01-11'), ending)).toBe('over');
  expect(eventState(at('2027-01-30'), ending)).toBe('gone');
});

test('a tab shows only while it has something to show, and only to those it is for', () => {
  const game = featureGames.find(({ key }) => key === 'dota-2');
  if (!game) throw new Error('No Dota 2');
  const tabs = [
    ...game.tabs.filter(({ key }) => key !== 'event'),
    { key: 'event', label: 'De_Tab', icon: 'ticket', shown: () => false } as const,
  ];
  expect(tabsFor({ ...game, tabs }, true).map(({ key }) => key)).toEqual([undefined, 'meta', 'combos', 'posting']);
  expect(tabsFor({ ...game, tabs }, false).map(({ key }) => key)).toEqual([undefined, 'meta', 'combos']);
});

test('every arena, item and level has words in the three languages', () => {
  const said = (one?: Words) => Boolean(one?.en && one.uk && one.ru);
  const arenas = stages.flatMap((stage) => stage.arenas.map(({ key }) => key));
  expect(arenas.filter((key) => !said(arenaWords[key]?.comes) || !said(arenaWords[key]?.todo))).toEqual([]);
  expect(Object.keys(arenaWords).filter((key) => !arenas.includes(key))).toEqual([]);
  expect(Object.keys(items).filter((key) => !said(reasons[key]))).toEqual([]);
  expect(Object.keys(reasons).filter((key) => !items[key])).toEqual([]);
  expect(souvenirs.filter(({ text }) => !said(text) || /[<>{}]/.test(JSON.stringify(Object.values(text))))).toEqual([]);
  expect(people.filter(({ key }) => !said(peopleWords[key]))).toEqual([]);
  expect(waysOf.filter(({ key }) => !said(wayWords[key]))).toEqual([]);
  for (const step of waysOf.flatMap(({ steps }) => steps)) {
    expect(stepWords(step, 'uk')).not.toBe('');
    expect(upgradeNames[step.type]).toBeDefined();
  }
  expect(difficultyWords).toHaveLength(difficulties.length);
  expect(basics.filter(({ icon }) => !(icon in shapes))).toEqual([]);
  // The site's font has no ʼ, and names of the game stay as they are.
  expect(JSON.stringify(words)).not.toMatch(/[\u02bc]/);
});

test('every hero has two whole builds of items we know', () => {
  expect(stages).toHaveLength(15);
  for (const { key, low, high } of heroes) {
    for (const build of [low, high]) {
      expect(build.items).toHaveLength(6);
      expect(build.swaps.length).toBeGreaterThan(1);
      for (const step of stepsOf(build)) {
        expect(step.pay).toBeGreaterThan(0);
        expect(stages[step.stage - 1]).toBeDefined();
      }
    }
    expect(partnersOf(key, 'high')).toHaveLength(4);
  }
});

test('an item made of an earlier one costs only the rest', () => {
  const build = (...keys: string[]) => ({
    ...hero('sniper').low,
    items: keys.map((item) => ({ item, share: 50, stage: 10 })),
  });
  const treads = stepsOf(build('power_treads', 'treads_of_ermacor'));
  expect(treads.map(({ pay }) => pay)).toEqual([1400, 4000]);
  expect(treads[1]?.from).toEqual(['power_treads']);
  // Kaya and Sange is no part of Trident by name, but both its halves are.
  expect(stepsOf(build('kaya_and_sange', 'dc_trident')).map(({ pay }) => pay)).toEqual([4000, 3000]);
  expect(totalOf(treads)).toBe(5400);
  expect(leftOf(treads, ['power_treads'])).toBe(4000);
  expect(goesInto('power_treads', build('treads_of_ermacor'))).toBe('treads_of_ermacor');
  expect(goesInto('bracer', build('treads_of_ermacor'))).toBeUndefined();
});

test('heroes are found by name, by item, by kind and by price', () => {
  const names = (filter: Partial<typeof firstFilter>) =>
    heroesFor({ ...firstFilter, ...filter }, 'low').map(({ name }) => name);
  expect(names({})).toHaveLength(31);
  expect(names({ search: ' legion ' })).toEqual(['Legion Commander']);
  expect(names({ search: 'battle fury' })).toEqual(['Ursa']);
  expect(names({ kind: 'front', free: true })).toEqual(['Kunkka', 'Legion Commander']);
  expect(names({ search: 'nobody' })).toEqual([]);
});

test('arenas are found by their name, by an enemy and by a boss', () => {
  expect(findArenas('gaoler').map(({ arena }) => en(arena.name))).toEqual(['Jailhouse Croak']);
  expect(findArenas('rimes').map(({ stage }) => stage)).toEqual([8]);
  expect(findArenas('replica').map(({ arena }) => en(arena.name))).toEqual(['Clockwork Cleaver']);
  expect(findArenas('кольячі').map(({ stage }) => stage)).toEqual([13, 14]);
  expect(findArenas('  ')).toEqual([]);
});

test('a passed stage leads to the next one that is not', () => {
  expect(goldBy(1)).toBe(1900);
  expect(goldOfRun).toBe(25_650);
  const skipped = withDone({ ...firstRun, done: [1] }, 0);
  expect(skipped).toMatchObject({ done: [1, 0], stage: 2 });
  expect(withDone(skipped, 0)).toMatchObject({ done: [1], stage: 2 });
  expect(withDone(firstRun, 14).stage).toBe(14);
});

test('a new run forgets what is done but keeps the hero', () => {
  const run = withBought(withDone({ ...firstRun, hero: 'axe', level: 'high' }, 0), 'assault');
  expect(isStarted(run)).toBe(true);
  expect(run.bought).toEqual({ axe: ['assault'] });
  expect(isStarted(withBought(withDone(run, 0), 'assault'))).toBe(false);
  const lasting = withOpened({ ...run, points: [3, 0, 0, 0, 0, 0, 0, 0] }, 'axe');
  const next = newRun(withTeammate(withSouvenir({ ...lasting, heroLevel: 20 }, 'tether'), 'sniper'));
  expect(next).toEqual({ ...firstRun, hero: 'axe', level: 'high', opened: ['axe'], points: lasting.points });
});

test('what was kept comes back, and broken or old parts of it do not', () => {
  const old = withBought(
    withDone({ ...firstRun, part: 'builds', arenas: { 0: 'combat_1_bubble_frogs' } }, 3),
    'assault',
  );
  // The first guide kept less.
  const { part, stage, done, hero: played, level, bought, arenas } = old;
  expect(readRun(JSON.stringify({ part, stage, done, hero: played, level, bought, arenas }))).toEqual(old);
  const run = {
    ...old,
    team: ['axe', 'sniper'],
    souvenirs: ['old_pebble'],
    grown: { old_pebble: 4 },
    heroLevel: 17,
    points: [8, 1, 0, 0, 0, 0, 0, 2],
    opened: ['axe'],
  };
  expect(readRun(JSON.stringify(run))).toEqual(run);
  expect(readRun(null)).toEqual(firstRun);
  expect(readRun('null')).toEqual(firstRun);
  expect(readRun('{oh')).toEqual(firstRun);
  expect(
    readRun(
      JSON.stringify({
        part: 'x',
        stage: 99,
        done: [0, 0, 'a', 77],
        hero: 'pudge',
        bought: { axe: ['gone', 3], sniper: 4 },
        arenas: { 0: 'old' },
        team: ['pudge', 7],
        souvenirs: ['nothing'],
        grown: { old_pebble: 3 },
        heroLevel: 'x',
        points: [-1, 0.5],
        opened: 3,
      }),
    ),
  ).toEqual({ ...firstRun, done: [0] });
});

test('points get dearer, and all of them can be bought', () => {
  expect([0, 1, 2, 10].map(cogsFor)).toEqual([0, 20, 42, 290]);
  expect([0, 19, 20, 41, 42, 1_000_000].map(pointsFor)).toEqual([0, 0, 1, 1, 2, allPoints]);
  expect(allPoints).toBe(146);
  expect(cogsFor(allPoints)).toBe(24_090);
  expect(spentOn([4, 0, 0, 0, 0, 0, 0, 1])).toBe(7);
});

test('a plan spends what there is, on what most players of the hero have', () => {
  const build = hero('sniper').high;
  for (const budget of [1, 9, 40, allPoints]) expect(spentOn(planFor(build, budget))).toBe(budget);
  const points = planFor(build, 30);
  const next = nextStep(build, points);
  expect(next && points[next.way]).toBe(next?.step);
  expect(nextStep(build, planFor(build, allPoints))).toBeUndefined();
  expect(nextStep(build, points, 0)).toBeUndefined();
  expect(forCogs('high').every(({ cogs }) => cogs > 0)).toBe(true);
});

test('the team picker leaves out the teammates and heroes one does not have', () => {
  expect(pairOf('axe', 'sniper', 'high').winRate).toBe(pairOf('sniper', 'axe', 'high').winRate);
  const run = { ...firstRun, level: 'high' as const, team: ['axe', 'sniper', 'lina'] };
  const found = picksFor(run, false);
  expect(found).toHaveLength(28);
  expect(found.map(({ winRate }) => winRate)).toEqual(found.map(({ winRate }) => winRate).sort((a, b) => b - a));
  expect(found[0]?.pairs.map((pair) => pair.hero)).toEqual(run.team);
  expect(picksFor(run, true).every((one) => one.hero.cogs === 0)).toBe(true);
  expect(picksFor(withOpened(run, 'kez'), true).some((one) => one.hero.key === 'kez')).toBe(true);
  expect(withTeammate(run, 'kez').team).toEqual(run.team);
  expect(withTeammate(run, 'axe').team).toEqual(['sniper', 'lina']);
  // Alone, a hero goes by what they win anyway, and fills nothing.
  expect(picksFor(firstRun, false).every(({ fills, pairs }) => fills === null && pairs.length === 0)).toBe(true);
});

test('the team picker says what is missing and with whom a hero gains', () => {
  expect(missingIn([])).toEqual(['front', 'attack', 'spells']);
  expect(missingIn(['axe', 'sniper'])).toEqual(['spells']);
  const candidate = {
    hero: hero('axe'),
    winRate: 0,
    fills: null,
    pairs: [
      { hero: 'sniper', winRate: hero('axe').high.winRate + 5, games: 5000 },
      { hero: 'lina', winRate: 99, games: 3 },
    ],
  };
  expect(bestWith(candidate, 'high')).toEqual({ hero: 'sniper', more: 5 });
  expect(bestWith({ ...candidate, pairs: [] }, 'high')).toBeUndefined();
});

test('souvenirs are found by hero, by name in any language and by what they do', () => {
  expect(souvenirs).toHaveLength(184);
  const keys = (filter: Partial<typeof anySouvenir>) =>
    souvenirsFor({ ...anySouvenir, ...filter }).map(({ key }) => key);
  expect(keys({ search: 'камінчик' })).toEqual(['old_pebble']);
  expect(keys({ whose: 'axe' })[0]).toBe('raging_rotor');
  expect(keys({ whose: 'axe' })).not.toContain('tiny_boat');
  expect(keys({ whose: 'shared' })).not.toContain('raging_rotor');
  expect(keys({ good: true }).length).toBeLessThan(184);
  expect(keys({ search: 'nothing like it' })).toEqual([]);
});

test('the calculator follows the rules of the game', () => {
  const bare = sumsOf({ ...firstRun, hero: 'axe' });
  expect(bare).toMatchObject({ str: 25, agi: 18, int: 18, health: 700, mana: 291, armor: 3, damage: 58, haste: 118 });
  expect(bare).toMatchObject({ speed: 315, lives: 2, gold: 0, range: 150 });
  expect(bare.magic).toBeCloseTo(27.25);
  expect(bare.hits).toBeCloseTo(1.18 / 1.7);
  expect(sumsOf({ ...firstRun, hero: 'axe', heroLevel: 11 }).str).toBeCloseTo(52);
  expect(stoppedBy(65)).toBeCloseTo(0.796, 3);
  expect(stoppedBy(-10)).toBeCloseTo(-0.375);
});

test('the calculator adds upgrades, items and souvenirs', () => {
  const run = { ...firstRun, hero: 'axe', heroLevel: 10 };
  const bare = sumsOf(run);
  // All of Resources: 9 health a level and two lives. Two steps of Power: 6 strength.
  const upgraded = sumsOf({ ...run, points: [1, 8, 2, 0, 0, 0, 0, 0] });
  expect(upgraded.health - bare.health).toBeCloseTo(9 * 10 + 6 * 20);
  expect(upgraded).toMatchObject({ lives: 4, gold: 25 });
  // Only the best boots count, and an item that went into another is not carried.
  expect(carried(['power_treads', 'treads_of_ermacor', 'gone'])).toEqual(['treads_of_ermacor']);
  expect(sumsOf({ ...run, bought: { axe: ['phase_boots', 'arcane_boots'] } }).speed).toBe(315 + 55);
  const pebble = { ...run, souvenirs: ['old_pebble'], grown: { old_pebble: 3 } };
  expect(sumsOf(pebble).damage - bare.damage).toBeCloseTo(60);
  expect(sumsOf(pebble).haste).toBeCloseTo(bare.haste * 0.85);
  // A hero of all three attributes gets a third of the main one to each.
  const marci = { ...firstRun, hero: 'marci' };
  expect(sumsOf({ ...marci, points: [0, 0, 1, 0, 0, 0, 0, 0] }).agi - sumsOf(marci).agi).toBeCloseTo(1);
});
