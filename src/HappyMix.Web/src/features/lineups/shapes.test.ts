import { expect, test } from 'vitest';
import type { LineupPosition } from '@/api/generated';
import { inside, middle, polygon, rectangle, spotAt } from './shapes';

const big = rectangle({ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 });
const small = rectangle({ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.6 });
const spot = (name: string, shape: LineupPosition['shape']) => ({ name, shape }) as LineupPosition;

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
  expect(middle(small)).toEqual({ x: 0.5, y: 0.5 });
});
