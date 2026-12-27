import { expect, test } from 'vitest';
import { shapes } from '@/components/icons';
import { featureGames, tabsFor } from '../games';
import {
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
  type Hero,
  heroes,
  heroesFor,
  isStarted,
  items,
  leftOf,
  newRun,
  readRun,
  reasons,
  stages,
  stepsOf,
  totalOf,
  type Words,
  withBought,
  withDone,
} from './event';
import { daysLeft, type EventDates, eventState } from './when';
import words from './words.json';

const dates: EventDates = { starts: '2026-12-03', ends: null, checked: '2026-12-27' };
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
const hero = (key: string) => heroes.find((one) => one.key === key) as Hero;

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
  expect(difficultyWords).toHaveLength(difficulties.length);
  expect(basics.filter(({ icon }) => !(icon in shapes))).toEqual([]);
  // The site's font has no ʼ, and names of the game stay as they are.
  expect(JSON.stringify(words)).not.toMatch(/[\u02bc]/);
});

test('every hero has two whole builds of items we know', () => {
  expect(stages).toHaveLength(15);
  for (const { low, high, partners } of heroes) {
    for (const build of [low, high]) {
      expect(build.items).toHaveLength(6);
      expect(build.swaps.length).toBeGreaterThan(1);
      for (const step of stepsOf(build)) {
        expect(step.pay).toBeGreaterThan(0);
        expect(stages[step.stage - 1]).toBeDefined();
      }
    }
    expect(partners.every((partner) => hero(partner.hero))).toBe(true);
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
  expect(findArenas('gaoler').map(({ arena }) => arena.name)).toEqual(['Jailhouse Croak']);
  expect(findArenas('rimes').map(({ stage }) => stage)).toEqual([8]);
  expect(findArenas('replica').map(({ arena }) => arena.name)).toEqual(['Clockwork Cleaver']);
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
  expect(newRun(run)).toMatchObject({ hero: 'axe', level: 'high', done: [], bought: {}, stage: 0 });
});

test('what was kept comes back, and broken or old parts of it do not', () => {
  const run = withBought(
    withDone({ ...firstRun, part: 'builds', arenas: { 0: 'combat_1_bubble_frogs' } }, 3),
    'assault',
  );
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
      }),
    ),
  ).toEqual({ ...firstRun, done: [0] });
});
