import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { WikiData } from '@/api/generated';
import { vaults } from './vaults';
import { countOf, jobOf, openWiki, partWith, search, sourcesOf } from './wiki';

const data = JSON.parse(readFileSync('../HappyMix.Application/Barotrauma/wiki.json', 'utf8')) as WikiData;
const everything = { find: '', kind: 'all', dlc: false } as const;
const ids = (list: { id: string }[]) => list.map(({ id }) => id);

it('finds things by a name in any language, the closest first', () => {
  expect(search(data, { ...everything, find: 'steel' }).items[0]?.id).toBe('steel');
  expect(ids(search(data, { ...everything, find: 'деревʼяна' }).items)).toEqual(['woodenleg']);
  expect(ids(search(data, { ...everything, find: "дерев'яна" }).items)).toEqual(['woodenleg']);
  expect(search(data, { ...everything, find: 'кровотечение' }).afflictions[0]?.id).toBe('bleeding');
  // Then those whose advice mentions it.
  const { submarines } = search(data, { ...everything, find: 'dugong' });
  expect(submarines[0]?.id).toBe('dugong');
  expect(submarines.length).toBeGreaterThan(1);
  expect(ids(search(data, { ...everything, find: 'дрон' }).submarines)).toContain('remora');
});

it('filters by kind and by the expansion', () => {
  const medicine = search(data, { ...everything, kind: 'medical' }).items;
  expect(medicine.length).toBeGreaterThan(40);
  expect(medicine.every(({ kind }) => kind === 'medical')).toBe(true);
  const fresh = search(data, { ...everything, dlc: true });
  expect(fresh.items.every(({ dlc }) => dlc)).toBe(true);
  expect(countOf(fresh, 'jobs')).toBe(0);
  expect(partWith(fresh, 'jobs')).toBe('items');
  expect(partWith(search(data, { ...everything, find: 'zzz' }), 'jobs')).toBe('jobs');
});

it('says where an item comes from', () => {
  const texts = JSON.parse(readFileSync('src/texts/en.json', 'utf8')) as Record<string, string>;
  const t = (key: string, ...values: (string | number)[]) =>
    (texts[`App_${key}`] ?? texts[key] ?? key).replace(/\{(\d)\}/g, (_, at) => `${values[Number(at)]}`);
  const from = (id: string) => {
    const item = data.items.find((one) => one.id === id);
    return item ? sourcesOf(item, t) : [];
  };
  expect(from('physicorium')).toEqual([
    ['Shops', ['Research outposts, mining outposts', 'Where the difficulty is at least 35%']],
    ['Ore outside', ['The Aphotic Plateau, The Great Sea, Hydrothermal Wastes: caves, the abyss']],
    ['Chests and cabinets', ['Wrecks, alien ruins']],
  ]);
  expect(from('steel')[0]).toEqual(['Shops', ['Outposts of every kind and colonies']]);
  expect(from('fiberplant')).toContainEqual(['Grows outside', ['Everywhere: tunnel walls, caves']]);
  expect(from('fiberplant')).toContainEqual(['Gardening', ['Can be grown on board']]);
});

it('explains the artifact quest, with a plan for both vaults', () => {
  expect(search(data, everything).ruins).toHaveLength(6);
  expect(countOf(search(data, { ...everything, find: 'лабиринт' }), 'ruins')).toBe(1);
  for (const [id, { marks }] of Object.entries(vaults)) {
    const text =
      data.ruins
        .find((chapter) => chapter.id === id)
        ?.steps.map(({ en }) => en)
        .join(' ') ?? '';
    for (const { label } of marks) if (label) expect(text).toContain(label);
  }
});

it('knows the links the other way round', () => {
  const wiki = openWiki(data);
  expect(wiki.usedIn('steel')).toContain('weldingtool');
  expect(wiki.madeFrom('steel')).toContain('weldingtool');
  expect(wiki.taughtBy('cigar')).toEqual(['sailorwithnoname']);
  expect(wiki.cures('calyxanide')).toEqual(['huskinfection']);
  expect(wiki.droppedBy('alienblood')).toContain('crawler');
  expect(wiki.placeOf('quickdraw')?.tree.id).toBe('gunslinger');
  expect(wiki.jobs.map(({ id }) => jobOf(id))).toContain('medicalDoctor');
});
