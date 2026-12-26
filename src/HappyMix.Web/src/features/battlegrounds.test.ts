import { expect, test } from 'vitest';
import type { BattlegroundsCard } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';
import {
  type CardChoice,
  compareTexts,
  differences,
  faceOf,
  filterCount,
  find,
  goesWith,
  keywordsIn,
  numbersChanged,
  originalOf,
  otherName,
  rangeText,
  readCards,
  renderOf,
  runsOf,
  sortChanges,
  toggle,
  typeName,
  typesIn,
  untranslated,
  wordsOf,
} from './battlegrounds';

const t = (key: TextKey) => (key === 'Hs_Type_beast' ? 'Звір' : key);
const card = (name: string, more: Partial<BattlegroundsCard> = {}, text = '', ru = name): BattlegroundsCard => ({
  id: `BG_${name}`,
  kind: 'minion',
  tier: 1,
  attack: 1,
  health: 1,
  armor: null,
  cost: null,
  types: [],
  keywords: [],
  mentions: [],
  duos: false,
  greater: null,
  en: { name, text, power: null },
  ru: { name: ru, text: '', power: null },
  uk: null,
  ...more,
});

const rat = card(
  'Rat',
  { tier: 2, attack: 3, health: 2, types: ['beast'], keywords: ['deathrattle'] },
  '<b>Deathrattle:</b> Summon a Turtle.',
  'Ёжик и крыса',
);
const mum = card('Mum', { tier: 4, attack: 5, health: 5, types: ['beast'] }, 'Your Beasts have +5 Attack.');
const baron = card('Baron', { tier: 5, mentions: ['deathrattle'] }, 'Your <b>Deathrattles</b> trigger twice.');
const pirate = card('Pirate', { tier: 6, types: ['pirate'], duos: true });
const amalgam = card('Amalgam', { tier: 2, types: ['all'] });
const ring = card('Ring', { kind: 'spell', tier: 2, attack: null, health: null, cost: 1 }, 'Give a Beast +1/+1.');
const hero = card('Turtle Lord', { kind: 'hero', tier: null, attack: null, health: 30, armor: 5 });
const cards = [pirate, rat, mum, baron, amalgam, ring, hero];
const names = (choice: CardChoice) => find(cards, choice, 'en', t).found.map(({ en }) => en.name);

test('our Ukrainian is searched too and has the official name beside it; an untranslated card stays English', () => {
  const uk = { name: 'Щур', text: 'Дайте істоті +1 до здоров’я.', power: null };
  const ours = { ...rat, uk };
  expect(wordsOf(ours, 'uk').name).toBe('Щур');
  expect(originalOf(ours, 'uk')?.name).toBe('Rat');
  expect(otherName(ours, 'uk')).toBe('Rat');
  expect(originalOf(ours, 'ru')).toBeUndefined();
  for (const q of ['щур', "здоров'я", 'turtle', 'ежик'])
    expect(find([ours, mum], { q }, 'uk', t).found.map(({ en }) => en.name)).toEqual(['Rat']);
  expect([wordsOf(mum, 'uk').name, untranslated(mum, 'uk'), untranslated(mum, 'en'), untranslated(ours, 'uk')]).toEqual(
    ['Mum', true, false, false],
  );

  // A patch is told in Ukrainian only when both of its sides are.
  const after = { ...ours, en: { ...ours.en, text: 'New.' }, uk: { ...uk, text: 'Дайте істоті +2 до здоров’я.' } };
  const told = differences(ours, after, 'uk', t);
  expect([
    told.lang,
    told.untranslated,
    told.texts?.[1].filter(({ changed }) => changed).map(({ text }) => text),
  ]).toEqual(['uk', false, ['+2']]);
  const later = differences(ours, { ...after, uk: null }, 'uk', t);
  expect([later.lang, later.untranslated, later.text]).toEqual(['en', true, 'New.']);
});

test('an address keeps only choices that exist, without the usual ones', () => {
  expect(
    readCards({ q: 55, kind: 'minion', tier: 3, type: 'beast,mech', lobby: true, sort: 'tier', build: 7 }),
  ).toEqual({ q: '55', tier: 3, type: 'beast,mech', lobby: true, build: 7 });
  expect(
    readCards({
      kind: 'x',
      tier: '9',
      type: '<b>',
      lobby: true,
      atk: '-',
      hp: '3',
      card: '../x',
      build: -1,
      view: 'x',
    }),
  ).toEqual({});
  expect(readCards({ atk: '3-', hp: '-10', word: 'startOfCombat', duos: 'no', change: 'added' })).toEqual({
    atk: '3-',
    hp: '-10',
    word: 'startOfCombat',
    duos: 'no',
    change: 'added',
  });
  expect([rangeText(3, undefined), rangeText(undefined, 0), rangeText(undefined, undefined)]).toEqual([
    '3-',
    '-0',
    undefined,
  ]);
});

test('types are picked and taken away, and the lobby goes with the last one', () => {
  const two = toggle({ type: 'beast', lobby: true }, 'type', 'mech');
  expect(two).toEqual({ type: 'beast,mech', lobby: true });
  expect(filterCount(two)).toBe(2);
  expect(toggle({ type: 'beast', lobby: true }, 'type', 'beast')).toEqual({});
});

test('cards are found by every filter', () => {
  expect(names({})).toEqual(['Amalgam', 'Rat', 'Mum', 'Baron', 'Pirate']);
  expect(names({ tier: '2,6' })).toEqual(['Amalgam', 'Rat', 'Pirate']);
  // An amalgam is of every type; a lobby also has what has no type.
  expect(names({ type: 'beast' })).toEqual(['Amalgam', 'Rat', 'Mum']);
  expect(names({ type: 'beast', lobby: true })).toEqual(['Amalgam', 'Rat', 'Mum', 'Baron']);
  // Cards that have a keyword, and those about it.
  expect(names({ word: 'deathrattle' })).toEqual(['Rat', 'Baron']);
  expect(names({ atk: '3-5', hp: '-2' })).toEqual(['Rat']);
  expect(names({ kind: 'all', hp: '20-' })).toEqual([]);
  expect(names({ duos: 'only' })).toEqual(['Pirate']);
  expect(names({ duos: 'no', tier: '6' })).toEqual([]);
  expect(names({ sort: 'attack' }).slice(0, 2)).toEqual(['Mum', 'Rat']);
  expect(names({ sort: 'name' })).toEqual(['Amalgam', 'Baron', 'Mum', 'Pirate', 'Rat']);
});

test('the search looks at names and texts of both languages and at our own names of types', () => {
  expect(names({ q: 'ежик' })).toEqual(['Rat']);
  expect(names({ q: 'звір' })).toEqual(['Rat', 'Mum']);
  expect(names({ q: 'deathrattles twice' })).toEqual(['Baron']);
  // Those with the word in the name come first.
  expect(names({ q: 'turtle', kind: 'all' })).toEqual(['Turtle Lord', 'Rat']);
  // Every kind says how many it has, so nothing found in another one stays unseen.
  const { found, counts, total } = find(cards, { q: 'beast' }, 'en', t);
  expect([found.length, counts, total]).toEqual([1, { minion: 1, spell: 1 }, 2]);
});

test('the choices are those the cards have', () => {
  expect(typesIn(cards)).toEqual(['beast', 'pirate']);
  expect(typesIn([card('New', { types: ['robot', 'undead'] })])).toEqual(['undead', 'robot']);
  expect(typeName('robot', t)).toBe('Robot');
  expect(keywordsIn(cards)).toEqual(['deathrattle']);
  expect(faceOf('beast', cards)?.en.name).toBe('Mum');
  expect(faceOf('demon', cards)).toBeUndefined();
  expect(renderOf('1', rat, 'uk')).toBe('/api/v1/servers/1/games/battlegrounds/pictures/BG_Rat/en');
  expect(renderOf('1', rat, 'ru', true)).toMatch(/BG_Rat\/ru\?large=true$/);
  expect(renderOf('1', hero, 'ru')).toBeUndefined();
});

test('cards go well together when one asks for the other', () => {
  // The ring and the mum ask for beasts, the baron for deathrattles; the nearest tier is first.
  expect(goesWith(rat, cards).map(({ en }) => en.name)).toEqual(['Ring', 'Mum', 'Baron']);
  expect(goesWith(baron, cards).map(({ en }) => en.name)).toEqual(['Rat']);
  expect(goesWith(pirate, cards)).toEqual([]);
});

const marked = (runs: ReturnType<typeof runsOf>) => runs.filter(({ changed }) => changed).map(({ text }) => text);

test('texts are compared word by word', () => {
  expect(runsOf('<b>Rally:</b> Get <i>it</i>.')).toEqual([
    { text: 'Rally:', bold: true, italic: false, changed: false },
    { text: ' Get ', bold: false, italic: false, changed: false },
    { text: 'it', bold: false, italic: true, changed: false },
    { text: '.', bold: false, italic: false, changed: false },
  ]);
  const [before, after] = compareTexts('Give your Beasts +1/+1 twice.', 'Give your minions +2/+1 twice.');
  expect([marked(before), marked(after)]).toEqual([['Beasts +1/+1'], ['minions +2/+1']]);
  const [none, all] = compareTexts('', 'New <b>words</b>');
  expect([none, marked(all)]).toEqual([[], ['New ', 'words']]);
  // Only the look changed: nothing to mark.
  expect(marked(compareTexts('A word', 'A <b>word</b>')[1])).toEqual([]);
});

test('a patch is sorted by what happened, with its changed numbers', () => {
  const stronger = { ...rat, attack: 4, tier: 3 };
  const changes = [
    { before: rat, after: stronger },
    { before: null, after: pirate },
    { before: ring, after: null },
  ];
  const { sorted, open } = sortChanges(changes, {}, t);
  expect([sorted.changed.length, sorted.added.length, sorted.removed.length, open]).toEqual([1, 1, 1, 'changed']);
  expect(sortChanges(changes, { type: 'pirate' }, t).open).toBe('added');
  expect(sortChanges(changes, { change: 'removed', q: 'rat' }, t)).toMatchObject({
    open: 'removed',
    sorted: { removed: [] },
  });
  expect(numbersChanged(rat, stronger)).toEqual([
    { label: 'Hs_Tier', before: 2, after: 3 },
    { label: 'Hs_Attack', before: 3, after: 4 },
  ]);
});
