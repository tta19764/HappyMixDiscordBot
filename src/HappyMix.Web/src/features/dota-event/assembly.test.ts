import { expect, test } from 'vitest';
import {
  anyItem,
  besides,
  counted,
  givesOf,
  type ItemFilter,
  into,
  itemsBy,
  itemsOf,
  later,
  recipeOf,
} from './assembly';
import { heroes, item, items } from './event';

const all = Object.keys(items);

test('every part is an item too, and no item costs less than its parts', () => {
  expect(all.flatMap((key) => item(key).parts).filter((part) => !items[part])).toEqual([]);
  expect(all.filter((key) => recipeOf(key) < 0)).toEqual([]);
  expect(all.filter((key) => !(item(key).cost > 0))).toEqual([]);
  expect(all.filter((key) => later(key).includes(key))).toEqual([]);
  const known = new Set(heroes.map(({ key }) => key));
  expect(
    all
      .flatMap((key) => [...(item(key).to ?? []), ...item(key).by.map(([hero]) => hero)])
      .filter((one) => !known.has(one)),
  ).toEqual([]);
});

test('an item knows what it goes into, at once and later', () => {
  expect(into('ring_of_protection')).toEqual(['pelt_of_the_old_wolf', 'pavise', 'broom_handle']);
  expect(later('ring_of_protection')).toEqual(expect.arrayContaining(['dc_elven_tunic', 'dc_trickster_cloak']));
  expect(into('dc_elven_tunic')).toEqual([]);
  for (const key of all) for (const part of item(key).parts) expect(into(part)).toContain(key);
});

test('what else is needed leaves out only the part one has', () => {
  expect(besides('moon_shard', 'hyperstone')).toEqual([{ key: 'hyperstone', count: 1 }]);
  expect(besides('desolator', 'blight_stone')).toEqual([{ key: 'mithril_hammer', count: 2 }]);
  expect(besides('dc_devils_will', 'dagon_5')).toEqual([]);
  expect(counted(['a', 'b', 'a'])).toEqual([
    { key: 'a', count: 2 },
    { key: 'b', count: 1 },
  ]);
  expect(recipeOf('ring_of_health')).toBe(0);
  expect(recipeOf('dc_apex')).toBe(7800 - 2000 - 2800);
});

test('the numbers of an item are told in the reader’s language', () => {
  const number = (value: number) => String(value).replace('.', ',');
  expect(givesOf('ring_of_health', 'uk', number)).toEqual(['+4,5 здоров’я за секунду']);
  expect(givesOf('talisman_of_evasion', 'en', number)).toEqual(['15% evasion']);
  expect(all.flatMap((key) => givesOf(key, 'ru', number)).filter((one) => /[{}]|NaN|undefined/.test(one))).toEqual([]);
});

test('items are found by name in any language, by kind and by hero', () => {
  const found = (filter: Partial<ItemFilter>) => itemsBy({ ...anyItem, ...filter });
  expect(found({}).map(({ kind }) => kind)).toEqual(['antique', 'built', 'part']);
  expect(found({}).flatMap(({ keys }) => keys)).toHaveLength(all.length);
  expect(found({ search: ' чоботи ермакора ' })).toEqual([{ kind: 'antique', keys: ['treads_of_ermacor'] }]);
  expect(found({ search: 'nothing like it' })).toEqual([]);
  expect(found({ kind: 'part' }).every(({ keys }) => keys.every((key) => item(key).parts.length === 0))).toBe(true);
  // The parts of what a hero builds are there too.
  const sniper = itemsOf('sniper');
  expect(sniper.has('hydras_breath') && sniper.has('blade_of_alacrity')).toBe(true);
  expect(sniper.has('dc_giants_ring')).toBe(false);
  expect(
    found({ hero: 'sniper' })
      .flatMap(({ keys }) => keys)
      .sort(),
  ).toEqual([...sniper].sort());
});
