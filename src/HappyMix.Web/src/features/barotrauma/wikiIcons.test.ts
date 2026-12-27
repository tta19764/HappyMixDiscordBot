import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { WikiData } from '@/api/generated';
import sheet from './items.json';
import { type EntryKind, openWiki } from './wiki';
import { chosen, iconCredits, itemSheet, partIcons, pathOf, pictureOf } from './wikiIcons';
import drawn from './wikiIcons.json';

const data = JSON.parse(readFileSync('../HappyMix.Application/Barotrauma/wiki.json', 'utf8')) as WikiData;
const wiki = openWiki(data);
const lists: [EntryKind, { id: string }[]][] = [
  ['talent', data.talents],
  ['item', data.items],
  ['affliction', data.afflictions],
  ['creature', data.creatures],
  ['submarine', data.submarines],
];

it('has a picture for everything in the wiki, and none that nothing uses', () => {
  const used = new Set<string>(Object.values(partIcons));
  for (const [kind, list] of lists)
    for (const { id } of list) {
      const { icon } = pictureOf(wiki, kind, id);
      expect(pathOf(icon), `${kind} ${id}`).toMatch(/^[Mm]/);
      used.add(icon);
    }
  expect(
    Object.values(drawn)
      .flatMap((icons) => Object.keys(icons))
      .toSorted(),
  ).toEqual([...used].toSorted());
});

it("has the game's own picture of every item, each in its place on the sheet", () => {
  expect(sheet.ids.toSorted()).toEqual(data.items.map(({ id }) => id).toSorted());
  const places = data.items.map(({ id }) => pictureOf(wiki, 'item', id).cell);
  expect(new Set(places.map((cell) => `${cell?.column} ${cell?.row}`)).size).toBe(data.items.length);
  // The size of a picture is in the head of the file, less one.
  const file = readFileSync('src/features/barotrauma/items.webp');
  expect(file.toString('latin1', 12, 16)).toBe('VP8X');
  expect([file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1]).toEqual([
    itemSheet.columns * 64,
    itemSheet.rows * 64,
  ]);
});

it('names only things that are in the wiki', () => {
  const known = Object.fromEntries(lists.map(([kind, list]) => [kind, new Set(list.map(({ id }) => id))]));
  for (const [kind, icons] of Object.entries(chosen))
    expect([...icons.keys()].filter((id) => !known[kind]?.has(id))).toEqual([]);
});

it('gives what a later update brings the picture of its kind', () => {
  const later = {
    item: () => ({ ...data.items[0], kind: 'medical' }) as WikiData['items'][number],
    submarine: () => undefined,
  };
  expect(pictureOf(later, 'item', 'new')).toEqual({ icon: 'medical-pack', tone: 'mint' });
  expect(pictureOf(later, 'creature', 'new').icon).toBe('fish-monster');
  expect(pictureOf(later, 'submarine', 'new').icon).toBe('submarine');
});

it('names everyone who drew them', () => {
  expect(iconCredits.authors.split(', ')).toHaveLength(Object.keys(drawn).length);
});
