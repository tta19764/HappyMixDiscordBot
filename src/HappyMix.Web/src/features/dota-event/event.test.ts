import { expect, test } from 'vitest';
import { shapes } from '@/components/icons';
import { featureGames, tabsFor } from '../games';
import {
  augmentsHad,
  augmentsNext,
  buildWith,
  carried,
  effectOf,
  firstBuys,
  goesInto,
  itemsNext,
  itemsToAdd,
  souvenirsNext,
  souvenirsToAdd,
  swapsFor,
  whyMore,
} from './advice';
import { givesOf } from './assembly';
import {
  allPoints,
  anySouvenir,
  arenaWords,
  augmentKey,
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
  spentOn,
  stages,
  type Words,
  waysOf,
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
import { adviceFor, forCogs, givenBy, layoutsFor } from './upgrades';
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
  expect(Object.keys(items).filter((key) => !said(reasons[key]) && givesOf(key, 'en', String).length === 0)).toEqual(
    [],
  );
  expect(Object.values(words.gives).filter((one) => !said(one))).toEqual([]);
  expect(Object.keys(reasons).filter((key) => !items[key])).toEqual([]);
  expect(souvenirs.filter(({ text }) => !said(text) || /[<>{}]/.test(JSON.stringify(Object.values(text))))).toEqual([]);
  expect(people.filter(({ key }) => !said(peopleWords[key]))).toEqual([]);
  for (const step of waysOf.flatMap(({ steps }) => steps))
    for (const language of ['en', 'uk', 'ru'] as const) expect(givenBy([step], language)[0]).toMatch(/^[^{}]{4,}$/);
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
  // Two of them make a Vambrace, and that goes into the Treads.
  expect(goesInto('bracer', build)).toBe('treads_of_ermacor');
  expect(goesInto('wraith_band', build)).toBeUndefined();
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
  const [augment] = sniper.high.augments;
  if (!souvenir || !second || !augment) throw new Error('Sniper has nothing');
  let run: Run = { ...firstRun, hero: 'sniper', level: 'high' };
  expect(augmentsNext(sniper, run)[0]).toMatchObject({ skill: augment.skill, holder: augment.into[0] });
  const last = augment.into.at(-1) ?? '';
  expect(augmentsNext(sniper, withBought(run, last))[0]?.holder).toBe(last);
  run = withAugment(withSouvenir(run, souvenir.key), augmentKey(augment));
  expect(souvenirsNext(sniper, run)[0]).toEqual(second);
  expect(augmentsNext(sniper, { ...run, souvenirs: [] })).toHaveLength(7);
  expect(augmentsHad(sniper, run)).toHaveLength(1);
  expect(readRun(JSON.stringify(run))).toEqual(run);
});

const played = (souvenirs: string[], level: Run['level'] = 'high'): Run => ({
  ...firstRun,
  hero: 'sniper',
  level,
  souvenirs,
});
const itemsWith = (run: Run) => buildWith(hero('sniper'), run).items;
const t = (key: string, ...values: (string | number)[]) => [key, ...values].join('|');

test('a souvenir changes the build, and without it the usual one is back', () => {
  const sniper = hero('sniper');
  const usual = itemsWith(played([]));
  expect(usual).toEqual(sniper.high.items);
  const changed = itemsWith(played(['training_scope']));
  const scepter = changed.find((one) => one.item === 'ultimate_scepter');
  expect(usual.some((one) => one.item === 'ultimate_scepter')).toBe(false);
  // One souvenir alone: the counted number itself.
  expect(scepter).toMatchObject({
    share: sniper.high.with.training_scope?.items?.ultimate_scepter,
    usual: sniper.high.more.find((one) => one.item === 'ultimate_scepter')?.share,
    by: ['training_scope'],
    mixed: false,
  });
  expect(changed).toHaveLength(6);
  expect(changed.map(({ stage }) => stage)).toEqual(changed.map(({ stage }) => stage).sort((a, b) => a - b));
  if (scepter) expect(whyMore(scepter, t, 'en')).toBe(`De_RaisedWith|${scepter.share}|Training Scope|${scepter.usual}`);
  expect(effectOf(sniper, played(['training_scope']), 'training_scope', t, 'en')).toContain("Aghanim's Scepter");
  const removed = withSouvenir(played(['training_scope']), 'training_scope');
  expect(itemsWith(removed)).toEqual(usual);
});

test('two souvenirs move the odds together, and each level has its own numbers', () => {
  const sniper = hero('sniper');
  const share = (run: Run) => itemsWith(run).find((one) => one.item === 'ultimate_scepter');
  const alone = share(played(['training_scope']))?.share ?? 0;
  const both = share(played(['training_scope', 'aggrons_lucky_tibia']));
  expect(both?.share).toBeGreaterThan(alone);
  expect(both).toMatchObject({ by: ['training_scope', 'aggrons_lucky_tibia'], mixed: true });
  if (both) expect(whyMore(both, t, 'en')).toMatch(/^De_RaisedAbout\|\d+\|Training Scope, Aggron/);
  expect(itemsWith(played(['training_scope'], 'low'))).not.toEqual(itemsWith(played(['training_scope'])));
  // One that makes everything of the build only less frequent is no reason to take it.
  for (const { by, share: now, usual } of itemsWith(played(Object.keys(sniper.high.with))))
    if (by?.length) expect(now).toBeGreaterThanOrEqual((usual ?? 0) + 5);
});

test('a souvenir nobody counted leaves the build alone and says so', () => {
  const sniper = hero('sniper');
  const unknown = souvenirs.find(({ key }) => !sniper.high.with[key])?.key ?? '';
  expect(itemsWith(played([unknown]))).toEqual(sniper.high.items);
  expect(itemsWith(played([unknown, 'training_scope']))).toEqual(itemsWith(played(['training_scope'])));
  expect(effectOf(sniper, played([unknown]), unknown, t, 'en')).toBe('De_NoChange');
  // Its winners seldom have the scepter that Training Scope brings.
  expect(effectOf(sniper, played(['side_gunner', 'training_scope']), 'side_gunner', t, 'en')).toBe(
    "De_Lowers|Aghanim's Scepter",
  );
  // This one brings Moon Shard, but next to Training Scope that is not among the six.
  expect(effectOf(sniper, played(['old_pebble']), 'old_pebble', t, 'en')).toBe('De_Raises|Moon Shard');
  expect(effectOf(sniper, played(['old_pebble', 'training_scope']), 'old_pebble', t, 'en')).toBe('De_NoChange');
});

test('whatever the souvenirs, a build has six different items and at most one pair of boots', () => {
  for (const one of heroes)
    for (const level of ['low', 'high'] as const) {
      const keys = Object.keys(one[level].with);
      expect(keys.every((key) => souvenirs.some((known) => known.key === key))).toBe(true);
      for (const own of [
        ...keys.map((key) => [key]),
        ...keys.map((key, index) => [key, ...keys.slice(index, index + 4)]),
      ]) {
        const build = buildWith(one, { level, souvenirs: [...new Set(own)] });
        expect(new Set(build.items.map((step) => step.item)).size).toBe(6);
        expect(build.items.filter((step) => items[step.item]?.boots).length).toBeLessThan(2);
        expect(build.items.every(({ share }) => share >= 0 && share <= 100)).toBe(true);
      }
    }
});

test('what a souvenir brought follows the rules of the shop', () => {
  const run = played(['training_scope']);
  const build = buildWith(hero('sniper'), run);
  expect(keysOf(itemsNext(build, []))).toContain('ultimate_scepter');
  expect(keysOf(itemsNext(build, ['ultimate_scepter']))).not.toContain('ultimate_scepter');
  expect(keysOf(firstBuys({ ...build, first: [{ item: 'ultimate_scepter', share: 9 }] }, []))).toEqual([]);
});

test('the augments of a souvenir come and go with it', () => {
  const sniper = hero('sniper');
  const own = (run: Run) => augmentsNext(sniper, run).filter((one) => one.souvenir);
  expect(own(played([]))).toEqual([]);
  expect(own(played(['training_scope']))).toMatchObject([{ skill: 'training_scope', what: 'power' }]);
  const run = withAugment(played(['training_scope']), 'training_scope.power');
  expect(own(run)).toEqual([]);
  expect(augmentsHad(sniper, run)).toHaveLength(1);
  expect(readRun(JSON.stringify(run))).toEqual(run);
  // Axe can't have it.
  expect(augmentsNext(hero('axe'), played(['training_scope'])).some((one) => one.souvenir)).toBe(false);
  const shares = augmentsNext(sniper, played(['training_scope', 'drum_magazine'])).map(({ share }) => share);
  expect(shares).toEqual([...shares].sort((a, b) => b - a));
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
  const lasting = withOpened({ ...run, points: 3 }, 'axe');
  const next = newRun(withTeammate(withSouvenir(withLearned(lasting, 4), 'tether'), 'sniper'));
  expect(next).toEqual({ ...firstRun, hero: 'axe', level: 'high', opened: ['axe'], points: 3 });
});

test('pressing a skill learns all before it, and the last one is forgotten', () => {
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
    points: 21,
    opened: ['axe'],
  };
  // Steps were marked one by one before: what they cost is the number of points.
  const marked = [8, 1, 0, 0, 0, 0, 0, 2];
  expect(readRun(JSON.stringify({ ...run, points: marked }))).toEqual(run);
  expect(readRun(JSON.stringify({ ...run, points: 999 })).points).toBe(allPoints);
  expect(readRun(JSON.stringify({ ...run, points: marked.map(() => 99) })).points).toBe(allPoints);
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

test('points stay between nothing and what everything costs', () => {
  expect(allPoints).toBe(146);
  expect(withPoints(firstRun, 41).points).toBe(41);
  expect(withPoints(firstRun, -1).points).toBe(0);
  expect(withPoints(firstRun, 500).points).toBe(allPoints);
  expect(spentOn([4, 0, 0, 0, 0, 0, 0, 1])).toBe(7);
  expect(forCogs('high').every(({ cogs }) => cogs > 0)).toBe(true);
});

const everyBuild = heroes.flatMap(({ low, high }) => [low, high]);
/** The steps that could be taken next. */
const openTo = (layout: readonly number[]) => waysOf.flatMap(({ steps }, way) => steps.slice(layout[way]).slice(0, 1));

test('the best bonuses never cost more than there is, and leave nothing that could be bought', () => {
  for (const build of everyBuild)
    layoutsFor(build).forEach((layout, points) => {
      const left = points - spentOn(layout);
      expect(layout).toHaveLength(waysOf.length);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(openTo(layout).every(({ cost }) => cost > left)).toBe(true);
    });
});

test('no other layout has more in common with the players of the hero', () => {
  // All layouts of up to twelve points, one by one.
  const all = (way: number, points: number): number[][] =>
    way === waysOf.length
      ? [[]]
      : [0, ...(waysOf[way]?.steps ?? []).map((_, step) => step + 1)].flatMap((count) => {
          const left = points - spentOn([...Array(way).fill(0), count]);
          return left < 0 ? [] : all(way + 1, left).map((rest) => [count, ...rest]);
        });
  const worth = (shares: (number | null)[][], layout: readonly number[]) =>
    layout.reduce(
      (sum, count, way) =>
        (waysOf[way]?.steps ?? [])
          .slice(0, count)
          .reduce((before, { cost }, step) => before + cost * (shares[way]?.[step] ?? 0), sum),
      0,
    );
  for (const points of [1, 4, 7, 9]) {
    const others = all(0, points);
    for (const build of [hero('sniper').low, hero('axe').high]) {
      const best = worth(build.points, layoutsFor(build)[points] ?? []);
      // Two of 0.2 make up for steps that 0% have.
      expect(best).toBeGreaterThanOrEqual(Math.max(...others.map((one) => worth(build.points, one))) - 0.2 * points);
    }
  }
});

test('more points change the layout only a little, and what comes next only adds', () => {
  for (const build of everyBuild) {
    const layouts = layoutsFor(build);
    layouts.slice(1).forEach((layout, points) => {
      const gone = (layouts[points] ?? []).reduce(
        (sum, count, way) => sum + Math.max(0, count - (layout[way] ?? 0)),
        0,
      );
      expect(gone).toBeLessThanOrEqual(4);
    });
  }
  const build = hero('sniper').high;
  for (const points of [0, 13, 40, 99]) {
    const { layout, next } = adviceFor(build, points);
    if (!next) throw new Error('Nothing comes next');
    const then = adviceFor(build, points + next.points).layout;
    expect(then.every((count, way) => count >= (layout[way] ?? 0))).toBe(true);
    expect(next.steps.length).toBeGreaterThan(0);
    expect(spentOn(then) - spentOn(layout)).toBe(next.steps.reduce((sum, { cost }) => sum + cost, 0));
  }
});

test('steps that nobody counted come last, and with all points everything is there', () => {
  const build = hero('sniper').high;
  expect(build.points.map((shares) => shares.includes(null))).toEqual(
    waysOf.map(({ key }) => !/power|survival/.test(key)),
  );
  expect(adviceFor(build, 60)).toMatchObject({ guessed: false });
  expect(adviceFor(build, 130)).toMatchObject({ guessed: true });
  expect(adviceFor(build, allPoints)).toEqual({ layout: waysOf.map(() => 8), left: 0, next: null, guessed: true });
  expect(adviceFor(build, 0)).toMatchObject({ layout: waysOf.map(() => 0), left: 0, guessed: false });
});

test('the same bonuses are added up', () => {
  const steps = (key: string) => waysOf.find((way) => way.key === key)?.steps ?? [];
  expect(givenBy(steps('shop').slice(0, 3), 'en')).toEqual(['+50 gold at the start', 'Rerolls 5% cheaper']);
  expect(givenBy(steps('shop'), 'uk')).toContain('Безкоштовних замін за забіг: +2');
  expect(givenBy(steps('power'), 'en')).toContain('That augment is one rarity better ×2');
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
