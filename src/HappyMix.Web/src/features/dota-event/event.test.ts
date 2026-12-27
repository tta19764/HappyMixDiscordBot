import { expect, test } from 'vitest';
import { shapes } from '@/components/icons';
import { featureGames, tabsFor } from '../games';
import {
  augmentKey,
  augmentsNext,
  carried,
  firstBuys,
  goesInto,
  itemsNext,
  itemsToAdd,
  souvenirsNext,
  souvenirsToAdd,
  swapsFor,
} from './advice';
import {
  anySouvenir,
  arenaWords,
  basics,
  difficulties,
  difficultyWords,
  findArenas,
  firstFilter,
  firstRun,
  goldBy,
  goldOfRun,
  heroes,
  heroesFor,
  heroOf,
  isStarted,
  items,
  type Name,
  newRun,
  people,
  peopleWords,
  type Run,
  readRun,
  reasons,
  say,
  souvenirs,
  souvenirsFor,
  stages,
  type Words,
  withAugment,
  withBought,
  withDone,
  withLearned,
  withOpened,
  withPoints,
  withSouvenir,
  withTeammate,
} from './event';
import { bestWith, missingIn, pairOf, partnersOf, picksFor } from './picks';
import { forCogs, spentOn, stepsNext, stepWords, upgradeNames, waysOf, wayWords } from './upgrades';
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
      const next = itemsNext(build, []);
      expect(next.map((step) => step.key)).toEqual(build.items.map((step) => step.item));
      expect(next.every(({ stage, pay }) => stages[stage - 1] && pay > 0)).toBe(true);
      expect(build.items.filter((step) => items[step.item]?.boots).length).toBeLessThan(2);
    }
    expect(partnersOf(key, 'high')).toHaveLength(4);
  }
});

const buildOf = (...keys: string[]) => ({
  ...hero('sniper').high,
  items: keys.map((item) => ({ item, share: 50, stage: 10 })),
});
const keysOf = (list: { key: string }[]) => list.map(({ key }) => key);

test('what is bought leaves the advice, and what it goes into comes first and costs the rest', () => {
  const build = buildOf('greater_crit', 'satanic', 'treads_of_ermacor');
  expect(keysOf(itemsNext(build, []))).toEqual(['greater_crit', 'satanic', 'treads_of_ermacor']);
  expect(keysOf(itemsNext(build, ['greater_crit']))).toEqual(['satanic', 'treads_of_ermacor']);
  expect(itemsNext(build, ['power_treads'])[0]).toMatchObject({
    key: 'treads_of_ermacor',
    cost: 5400,
    pay: 4000,
    from: ['power_treads'],
  });
  // Kaya and Sange is no part of Trident by name, but both its halves are.
  expect(itemsNext(buildOf('dc_trident'), ['kaya_and_sange'])[0]).toMatchObject({ pay: 3000 });
  // A part of something bought is not needed any more.
  expect(itemsNext(buildOf('power_treads'), ['treads_of_ermacor'])).toEqual([]);
  expect(carried(['power_treads', 'treads_of_ermacor'])).toEqual(['treads_of_ermacor']);
});

test('nobody is told to buy a second dear pair of boots or a seventh item', () => {
  const build = buildOf('greater_crit', 'treads_of_ermacor');
  expect(keysOf(itemsNext(build, ['guardian_greaves']))).toEqual(['greater_crit']);
  // Cheap ones are only a start.
  expect(itemsNext(build, ['phase_boots'])[1]).toMatchObject({ key: 'treads_of_ermacor', instead: 'phase_boots' });
  const full = ['assault', 'satanic', 'mjollnir', 'butterfly', 'octarine_core', 'power_treads'].filter(
    (key) => items[key],
  );
  expect(full).toHaveLength(6);
  expect(keysOf(itemsNext(build, full))).toEqual(['treads_of_ermacor']);
});

test('first purchases are for the start, later only the parts of the build', () => {
  const build = {
    ...buildOf('greater_crit', 'treads_of_ermacor'),
    first: ['power_treads', 'phase_boots', 'vladmir'].map((item) => ({ item, share: 30 })),
  };
  expect(firstBuys(build, [])).toEqual([
    { key: 'power_treads', into: 'treads_of_ermacor' },
    { key: 'phase_boots', into: undefined },
    { key: 'vladmir', into: undefined },
  ]);
  expect(keysOf(firstBuys(build, ['greater_crit']))).toEqual(['power_treads']);
  expect(keysOf(firstBuys(build, ['phase_boots']))).toEqual(['vladmir']);
  expect(goesInto('bracer', build)).toBeUndefined();
});

test('a trouble something bought helps with is not told about', () => {
  const build = {
    ...buildOf('assault'),
    swaps: [
      { trouble: 'hits' as const, items: ['shivas_guard', 'assault', 'satanic'] },
      { trouble: 'magic' as const, items: ['black_king_bar', 'pipe'] },
      { trouble: 'team' as const, items: ['guardian_greaves', 'dc_trickster_cloak'] },
    ],
  };
  expect(keysOf(swapsFor(build, []))).toEqual(['shivas_guard', 'black_king_bar', 'guardian_greaves']);
  expect(keysOf(swapsFor(build, ['satanic', 'phase_boots']))).toEqual(['black_king_bar', 'dc_trickster_cloak']);
});

test('souvenirs and augments that are there are not advised again', () => {
  const sniper = hero('sniper');
  const [souvenir, second] = sniper.souvenirs;
  const [augment] = sniper.augments;
  if (!souvenir || !second || !augment) throw new Error('Sniper has nothing');
  let run: Run = { ...firstRun, hero: 'sniper', level: 'high' };
  expect(augmentsNext(sniper, run)[0]).toMatchObject({ skill: augment.skill, holder: augment.into[0] });
  const last = augment.into.at(-1) ?? '';
  expect(augmentsNext(sniper, withBought(run, last))[0]?.holder).toBe(last);
  run = withAugment(withSouvenir(run, souvenir.key), augmentKey(augment));
  expect(souvenirsNext(sniper, run)[0]).toEqual(second);
  expect(augmentsNext(sniper, run)).toHaveLength(sniper.augments.length - 1);
  expect(readRun(JSON.stringify(run))).toEqual(run);
});

test('the pickers offer only what is not there, by name in any language', () => {
  const run = withSouvenir(withBought({ ...firstRun, hero: 'axe' }, 'assault'), 'raging_rotor');
  expect(itemsToAdd(run, 'assault')).toEqual([]);
  expect(itemsToAdd(run, 'чоботи ермакора')).toEqual(['treads_of_ermacor']);
  expect(itemsToAdd(run, '')).toHaveLength(Object.keys(items).length - 1);
  expect(keysOf(souvenirsToAdd(run, ''))).not.toContain('raging_rotor');
  expect(keysOf(souvenirsToAdd({ ...run, souvenirs: [] }, ''))[0]).toBe('raging_rotor');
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
  const next = newRun(withTeammate(withSouvenir(withLearned(lasting, 4), 'tether'), 'sniper'));
  expect(next).toEqual({ ...firstRun, hero: 'axe', level: 'high', opened: ['axe'], points: lasting.points });
});

test('pressing a step opens all before it, and the last one closes', () => {
  const run = withPoints(firstRun, 2, 5);
  expect(run.points).toEqual([0, 0, 5, 0, 0, 0, 0, 0]);
  expect(withPoints(run, 2, 5).points[2]).toBe(4);
  expect(withPoints(run, 2, 2).points[2]).toBe(2);
  expect(withLearned(withLearned(firstRun, 3), 3).learned).toEqual({ [firstRun.hero]: 2 });
});

test('what was kept comes back, and broken or old parts of it do not', () => {
  const old = withBought(withDone({ ...firstRun, part: 'mine', arenas: { 0: 'combat_1_bubble_frogs' } }, 3), 'assault');
  // The first guide kept less.
  const { stage, done, hero: played, level, bought, arenas } = old;
  for (const part of ['mine', 'cogs', 'builds'])
    expect(readRun(JSON.stringify({ part, stage, done, hero: played, level, bought, arenas }))).toEqual(old);
  const run = {
    ...old,
    team: ['axe', 'sniper'],
    souvenirs: ['old_pebble'],
    learned: { sniper: 4 },
    points: [8, 1, 0, 0, 0, 0, 0, 2],
    opened: ['axe'],
  };
  // The level and what a souvenir grew by are not asked any more.
  expect(readRun(JSON.stringify({ ...run, grown: { old_pebble: 4 }, heroLevel: 17 }))).toEqual(run);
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
        learned: { sniper: 'x', axe: -2 },
        augments: { axe: ['gone.damage', 4], sniper: 'x' },
        points: [-1, 0.5],
        opened: 3,
      }),
    ),
  ).toEqual({ ...firstRun, done: [0] });
});

test('the next upgrades are those most players of the hero have, of the ones that can be opened', () => {
  const build = hero('sniper').high;
  expect(spentOn([4, 0, 0, 0, 0, 0, 0, 1])).toBe(7);
  const points = [2, 0, 3, 0, 0, 1, 0, 0];
  const next = stepsNext(build, points, 3);
  expect(next).toHaveLength(3);
  const open = [...points];
  for (const { way, step, share } of next) {
    expect(step).toBe(open[way]);
    const others = waysOf.map((_, index) => build.points[index]?.[open[index] ?? 0] ?? 0);
    expect(share).toBe(Math.max(...others));
    open[way] = step + 1;
  }
  expect(
    stepsNext(
      build,
      waysOf.map(() => 8),
      3,
    ),
  ).toEqual([]);
  expect(stepsNext(build, firstRun.points, 100)).toHaveLength(64);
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
