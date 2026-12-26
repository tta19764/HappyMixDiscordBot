import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { WikiData } from '@/api/generated';
import { countOf, jobOf, openWiki, partWith, search } from './wiki';

const data = JSON.parse(readFileSync('../HappyMix.Application/Barotrauma/wiki.json', 'utf8')) as WikiData;
const everything = { find: '', kind: 'all', dlc: false } as const;
const ids = (list: { id: string }[]) => list.map(({ id }) => id);

it('finds things by a name in any language, the closest first', () => {
  expect(search(data, { ...everything, find: 'steel' }).items[0]?.id).toBe('steel');
  expect(ids(search(data, { ...everything, find: 'деревʼяна' }).items)).toEqual(['woodenleg']);
  expect(ids(search(data, { ...everything, find: "дерев'яна" }).items)).toEqual(['woodenleg']);
  expect(search(data, { ...everything, find: 'кровотечение' }).afflictions[0]?.id).toBe('bleeding');
  expect(ids(search(data, { ...everything, find: 'dugong' }).submarines)).toEqual(['dugong']);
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
