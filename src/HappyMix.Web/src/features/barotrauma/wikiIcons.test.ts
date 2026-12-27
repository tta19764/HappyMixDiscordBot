import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { WikiData } from '@/api/generated';
import creatures from './creatures.json';
import items from './items.json';
import submarines from './submarines.json';
import { type EntryKind, openWiki } from './wiki';
import { chosen, iconCredits, partIcons, pathOf, pictureOf, sheets } from './wikiIcons';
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

it.each([
  ['item', data.items, items, 'items', 64],
  ['creature', data.creatures, creatures, 'creatures', 240],
  ['submarine', data.submarines, submarines, 'submarines', 240],
] as const)(
  "has the game's own picture of every %s, each in its place on the sheet",
  (kind, list, { ids }, name, height) => {
    expect(ids.toSorted()).toEqual(list.map(({ id }) => id).toSorted());
    const places = list.map(({ id }) => pictureOf(wiki, kind, id).cell);
    expect(new Set(places.map((cell) => `${cell?.column} ${cell?.row}`)).size).toBe(list.length);
    // The size of a picture is in the head of the file, less one, or in the frame when nothing is see-through.
    const file = readFileSync(`src/features/barotrauma/${name}.webp`);
    const size =
      file.toString('latin1', 12, 16) === 'VP8X'
        ? [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1]
        : [file.readUInt16LE(26), file.readUInt16LE(28)];
    const { columns, rows, ratio } = sheets[kind];
    expect(size).toEqual([columns * height * ratio, rows * height]);
  },
);

it('names only things that are in the wiki', () => {
  const known = Object.fromEntries(lists.map(([kind, list]) => [kind, new Set(list.map(({ id }) => id))]));
  for (const [kind, icons] of Object.entries(chosen))
    expect([...icons.keys()].filter((id) => !known[kind]?.has(id))).toEqual([]);
});

it('gives what a later update brings the picture of its kind', () => {
  const later = {
    item: () => ({ ...data.items[0], kind: 'medical' }) as WikiData['items'][number],
  };
  expect(pictureOf(later, 'item', 'new')).toEqual({ icon: 'medical-pack', tone: 'mint' });
  expect(pictureOf(later, 'creature', 'new').icon).toBe('fish-monster');
  expect(pictureOf(later, 'submarine', 'new')).toEqual({ icon: 'submarine', tone: 'sky' });
});

it('names everyone who drew them', () => {
  expect(iconCredits.authors.split(', ')).toHaveLength(Object.keys(drawn).length);
});
