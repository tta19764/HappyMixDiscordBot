import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { WikiData } from '@/api/generated';
import { bandText, firstPlace, lacksOf, lights, sorted, waterEvery, waterings } from './garden';

const { plants } = JSON.parse(readFileSync('../HappyMix.Application/Barotrauma/wiki.json', 'utf8')) as WikiData;
const plant = (id: string) => {
  const found = plants.find((one) => one.id === id);
  if (!found) throw new Error(`No plant ${id}`);
  return found;
};
const grows = (place: Partial<typeof firstPlace>) =>
  sorted(plants, { ...firstPlace, ...place }).fit.map(({ id }) => id);

it('tells what grows in a place', () => {
  expect(grows({ light: 'dark' }).toSorted()).toEqual(['greengraspseed', 'raptorbaneseed', 'saltvineseed']);
  expect(grows({})).toContain('creepingorangevineseed');
  // Wild plants drink so much that only the sea is enough.
  expect(grows({ water: 'flooded', light: 'dark' })).toEqual(
    expect.arrayContaining(['fiberplant', 'elastinplant', 'yeastshroom', 'slimebacteria', 'aquaticpoppy']),
  );
  expect(grows({ water: 'flooded', light: 'grow' })).toContain('bladderkelp');
  expect(grows({ water: 'hydroponic', light: 'dark' })).toEqual(
    expect.arrayContaining(['aquaticpoppy', 'molochbolete']),
  );
});

it('tells why a plant does not grow', () => {
  expect(lacksOf(plant('banana'), { water: 'can', box: 'small', light: 'dark' })).toEqual(['box', 'dark']);
  expect(lacksOf(plant('yeastshroom'), { water: 'can', box: 'small', light: 'grow' })).toEqual(['dry', 'bright']);
  expect(lacksOf(plant('tobaccovineseed'), { water: 'flooded', box: 'small', light: 'grow' })).toEqual(['wet']);
  expect(waterEvery(plant('tobaccovineseed'), firstPlace)).toBe(4);
  expect(waterEvery(plant('tobaccovineseed'), { ...firstPlace, water: 'hydroponic' })).toBeNull();
  expect(waterEvery(plant('banana'), firstPlace)).toBeNull();
});

it('has a place for every plant, and a plant for every place', () => {
  const places = waterings.flatMap((water) => lights.map((light) => ({ water, light, box: 'large' as const })));
  expect(plants.filter((one) => places.every((place) => lacksOf(one, place).length > 0))).toEqual([]);
  expect(places.filter((place) => sorted(plants, place).fit.length === 0)).toEqual([]);
  for (const place of places) {
    const { fit, others } = sorted(plants, place);
    expect(fit.length + others.length).toBe(plants.length);
  }
});

it('says the limits in words', () => {
  const t = (key: string, ...values: number[]) => [key.slice(9), ...values].join(' ');
  expect(bandText({ from: 10, to: 90 }, '%', t)).toBe('10–90%');
  expect(bandText({ from: 3, to: null }, '', t)).toBe('From 3');
  expect(bandText({ from: 0, to: 15 }, '', t)).toBe('To 15');
  expect(bandText({ from: 0, to: null }, '', t)).toBe('Any');
});
