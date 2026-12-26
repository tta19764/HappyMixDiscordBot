import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { PhasmoMap } from '@/api/generated';
import { furnish } from './furniture';
import { draw } from './plan';
import { bySize, isFirst, kindOf, kindsIn, places } from './rooms';

const maps: PhasmoMap[] = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../HappyMix.Application/Phasmophobia/maps.en.json'), 'utf8'),
);

test('a room gets its kind from its name', () => {
  const kinds = Object.fromEntries(
    [
      "Nancy's Room",
      'Bathroom Hallway',
      'Office Toilet',
      'Basement Office',
      'Basement',
      'Storage Tent 1',
      'Food Tent',
      'Blue Tent',
      'Courtyard Corridor',
      'Courtyard',
      'Cafeteria',
      'Cafeteria Security',
      'Classroom 7',
    ].map((room) => [room, kindOf(room)]),
  );
  expect(kinds).toEqual({
    "Nancy's Room": 'sleep',
    'Bathroom Hallway': 'hall',
    'Office Toilet': 'bath',
    'Basement Office': 'work',
    Basement: 'storage',
    'Storage Tent 1': 'storage',
    'Food Tent': 'living',
    'Blue Tent': 'sleep',
    'Courtyard Corridor': 'hall',
    Courtyard: 'outside',
    Cafeteria: 'living',
    'Cafeteria Security': 'work',
    'Classroom 7': 'work',
  });
  expect(kindsIn(['Garage', 'Kitchen', 'Kitchen'])).toEqual(['living', 'storage']);
});

test('only names that say it are rooms for work, as that is also the kind of an unknown name', () => {
  const work =
    /office|classroom|lecture|library|chapel|security|control|visit|reception|waiting|inspection|study|studio|gym|basketball|infirmary|morgue|(operating|examination) room|restricted area/i;
  const rooms = maps.flatMap(({ plans }) => plans.flatMap((plan) => Object.values(plan.rooms)));
  expect(rooms.filter((room) => kindOf(room) === 'work' && !work.test(room))).toEqual([]);
});

test('every map has its kind of place and stands in one group', () => {
  expect(maps.filter(({ id }) => !places[id]).map(({ id }) => id)).toEqual([]);
  expect(bySize(maps).map(({ size }) => size)).toEqual(['small', 'medium', 'large']);
  expect(bySize(maps).flatMap((group) => group.maps)).toHaveLength(maps.length);
  expect(maps.filter(isFirst).map(({ id }) => id)).toEqual(['tanglewood', 'edgefield', 'ridgeview']);
});

test('furniture stays inside its room on every map, and only corridors are empty', () => {
  for (const map of maps)
    for (const plan of map.plans)
      for (const { name, inside } of draw(plan).rooms) {
        const path = furnish(name, inside);
        expect(path, `${map.id}: ${name}`).toBe(furnish(name, inside));
        expect(path).not.toMatch(/NaN|undefined/);
        if (kindOf(name) === 'hall') expect(path, name).toBe('');
        for (const [, x, y] of path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
          expect(Number(x), `${map.id}: ${name}`).toBeGreaterThanOrEqual(inside.x);
          expect(Number(x), `${map.id}: ${name}`).toBeLessThanOrEqual(inside.x + inside.width);
          expect(Number(y), `${map.id}: ${name}`).toBeGreaterThanOrEqual(inside.y);
          expect(Number(y), `${map.id}: ${name}`).toBeLessThanOrEqual(inside.y + inside.height);
        }
      }
});

test('every other room has furniture', () => {
  const bare = maps.flatMap((map) =>
    map.plans.flatMap((plan) =>
      draw(plan)
        .rooms.filter(({ name, inside }) => kindOf(name) !== 'hall' && !furnish(name, inside))
        .map(({ name }) => `${map.id}: ${name}`),
    ),
  );
  expect(bare).toEqual([]);
});
