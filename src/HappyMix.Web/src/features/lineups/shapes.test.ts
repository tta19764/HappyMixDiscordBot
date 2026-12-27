import { expect, test } from 'vitest';
import type { LineupPosition } from '@/api/generated';
import {
  byStart,
  byZone,
  clock,
  inside,
  layered,
  middle,
  placeNames,
  polygon,
  rectangle,
  secondsOf,
  spotAt,
  spotNamed,
} from './shapes';

const big = rectangle({ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 });
const small = rectangle({ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.6 });
const spot = (name: string, shape: LineupPosition['shape']) => ({ name, shape }) as LineupPosition;

test('times are read as people write them', () => {
  expect(['0:41', '1:05', '1.05', '65', ' 0:00 '].map(secondsOf)).toEqual([41, 65, 65, 65, 0]);
  expect(['', '  '].map(secondsOf)).toEqual([null, null]);
  expect(['1:5', '0:75', 'soon', '-3', '1:2:3'].map(secondsOf)).toEqual(Array(5).fill(undefined));
  expect([0, 41, 65, 600].map(clock)).toEqual(['0:00', '0:41', '1:05', '10:00']);
});

test('lineups stand in the order of the video', () => {
  const lineups = [null, 41, null, 4].map((startsAt, id) => ({ startsAt, id }));
  expect(byStart(lineups).map(({ id }) => id)).toEqual([3, 1, 0, 2]);
});

test('a point is inside a shape or not', () => {
  expect(inside(big, { x: 0.5, y: 0.5 })).toBe(true);
  expect(inside(big, { x: 0.95, y: 0.5 })).toBe(false);
  expect(
    inside(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
      ],
      { x: 0.8, y: 0.8 },
    ),
  ).toBe(false);
});

test('of spots over each other the smallest is meant', () => {
  const spots = [spot('Site', big), spot('Box', small), spot('Not drawn', [])];
  expect(spotAt(spots, { x: 0.5, y: 0.5 })?.name).toBe('Box');
  expect(spotAt(spots, { x: 0.2, y: 0.2 })?.name).toBe('Site');
  expect(spotAt(spots, { x: 0.01, y: 0.01 })).toBeUndefined();
});

test('shapes are drawn in a box of 100 by 100', () => {
  expect(polygon(small)).toBe('40,40 60,40 60,60 40,60');
  expect(middle(small).x).toBeCloseTo(0.5);
  expect(middle(small).y).toBeCloseTo(0.5);
});

test('the middle of a bent shape is inside of it', () => {
  const bent = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 0.2 },
    { x: 0.2, y: 0.2 },
    { x: 0.2, y: 1 },
    { x: 0, y: 1 },
  ];
  expect(inside(bent, middle(bent))).toBe(true);
});

test('names never cover each other and more fit on a bigger map', () => {
  const spots = Array.from({ length: 16 }, (_, index) => {
    const [x, y] = [(index % 4) / 4, Math.floor(index / 4) / 4];
    return { name: `n${index}`, label: `Place ${index}`, shape: rectangle({ x, y }, { x: x + 0.25, y: y + 0.25 }) };
  });
  const sizes = { held: { letter: 7, around: 26, height: 30 }, other: { letter: 6, around: 8, height: 17 } };
  const on = (width: number) =>
    placeNames(
      [],
      [...spots, ...spots.map((one) => ({ ...one, name: `${one.name}b` }))],
      { width, height: 120 },
      sizes,
      'n3b',
    );
  const [few, many] = [on(200), on(600)];
  expect(few.length).toBeLessThan(many.length);
  expect(few[0]?.name).toBe('n3b');
  for (const one of many)
    for (const other of many)
      if (one !== other)
        expect(Math.abs(one.x - other.x) * 600 >= 50 || Math.abs(one.y - other.y) * 120 >= 16.9).toBe(true);
  // Buttons are always there.
  expect(placeNames(spots, [], { width: 60, height: 60 }, sizes)).toHaveLength(16);
});

test('spots are grouped by zone and found by their name in any language', () => {
  const at = (name: string, label: string, zone: LineupPosition['zone']) => ({ ...spot(name, big), label, zone });
  const spots = [at('Site', 'Плент', 'b'), at('Mid', 'Мід', 'mid'), at('Ours', 'Кут', null), at('Box', 'Бокс', 'b')];
  expect(byZone(spots).map((group) => [group.zone, group.positions.map(({ name }) => name)])).toEqual([
    ['mid', ['Mid']],
    ['b', ['Box', 'Site']],
    [null, ['Ours']],
  ]);
  expect(spotNamed(spots, ' кут ')?.name).toBe('Ours');
  expect(spotNamed(spots, 'site')?.name).toBe('Site');
  expect(spotNamed(spots, 'Nowhere')).toBeUndefined();
  expect(layered([spot('Box', small), spot('Site', big), spot('None', [])]).map(({ name }) => name)).toEqual([
    'Site',
    'Box',
  ]);
});
